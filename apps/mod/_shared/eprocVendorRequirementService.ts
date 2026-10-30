import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { errValidate } from './fwUserFacingErrors.js';
import type { EprocCtx } from './eprocTenant.js';
import { completeTask } from './eprocWorkflowEngine.js';
import { WF_TABLE, WF_MSG } from './eprocWorkflowTypes.js';
import { assertReviewDecision, activationBlocked, reviewStatusFor, verifiedCompletion } from './eprocVendorRequirementRules.js';

/** Kategori dokumen lama ke kode jenis katalog. */
const KATEGORI_KODE: Record<string, string> = {
    nib: 'NIB',
    akta: 'AKTA_PENDIRIAN',
    izin: 'IZIN',
    pajak: 'LAP_PAJAK',
    keuangan: 'LAP_KEUANGAN',
};

/** Status versi saat penyedia menyimpan (draft) atau pengadaan mengisi (langsung disetujui). */
export function initialReviewStatus(ownData: boolean): 'draft' | 'approved' {
    return ownData ? 'draft' : 'approved';
}

/** Sumber baris versi: profil penyedia atau suntingan pengadaan. */
export function versionSource(ownData: boolean): 'profile' | 'pengadaan' {
    return ownData ? 'profile' : 'pengadaan';
}

/** Isi kolom versi pada insert bila skema repository sudah ada. */
export async function stampNewDokumenVersion(
    knex: Knex,
    row: Record<string, unknown>,
    input: { instansiId: string; vendorId: string; kategori: string; ownData: boolean; typeId?: string | null },
): Promise<void> {
    if (!(await knex.schema.hasColumn('vendor_dokumen', 'review_status'))) return;
    const status = initialReviewStatus(input.ownData);
    row.review_status = status;
    row.sumber = versionSource(input.ownData);
    row.versi = 1;
    if (!(await knex.schema.hasTable('vendor_requirement'))) return;
    let typeId = String(input.typeId ?? '').trim();
    let repeatable = false;
    if (typeId) {
        const picked = (await knex('vendor_requirement_type')
            .where({ vendor_requirement_type_id: typeId, instansi_id: input.instansiId })
            .first('vendor_requirement_type_id', 'is_repeatable')) as
            | { vendor_requirement_type_id?: string; is_repeatable?: boolean }
            | undefined;
        if (!picked?.vendor_requirement_type_id) return;
        typeId = picked.vendor_requirement_type_id;
        repeatable = Boolean(picked.is_repeatable);
    } else {
        const kode = KATEGORI_KODE[input.kategori];
        if (!kode) return;
        const type = (await knex('vendor_requirement_type')
            .where({ instansi_id: input.instansiId, kode })
            .first('vendor_requirement_type_id', 'is_repeatable')) as
            | { vendor_requirement_type_id?: string; is_repeatable?: boolean }
            | undefined;
        if (!type?.vendor_requirement_type_id) return;
        typeId = type.vendor_requirement_type_id;
        repeatable = Boolean(type.is_repeatable);
    }
    const docId = String(row.vendor_dokumen_id ?? '');
    const reqId = await ensureRequirement(knex, {
        instansiId: input.instansiId,
        vendorId: input.vendorId,
        typeId,
        instanceKey: repeatable && docId ? docId : null,
        userId: String(row.created_by ?? ''),
    });
    const maxRow = (await knex('vendor_dokumen').where({ vendor_requirement_id: reqId }).max({ v: 'versi' }).first()) as
        | { v?: string | number | null }
        | undefined;
    const nextVersi = Number(maxRow?.v ?? 0) + 1;
    row.versi = Number.isFinite(nextVersi) && nextVersi > 0 ? nextVersi : 1;
    row.vendor_requirement_id = reqId;
    row.requirement_type_id = typeId;
}

/** Setelah insert, arahkan latest/approved ke baris baru. */
export async function pointRequirementAtVersion(
    knex: Knex,
    row: { vendor_requirement_id?: unknown; vendor_dokumen_id?: unknown; review_status?: unknown },
): Promise<void> {
    const reqId = String(row.vendor_requirement_id ?? '');
    const docId = String(row.vendor_dokumen_id ?? '');
    if (!reqId || !docId || !(await knex.schema.hasTable('vendor_requirement'))) return;
    const patch: Record<string, unknown> = { latest_version_id: docId, updated_at: knex.fn.now() };
    if (row.review_status === 'approved') patch.approved_version_id = docId;
    await knex('vendor_requirement').where({ vendor_requirement_id: reqId }).update(patch);
}

/** Satu instance kelengkapan per vendor+jenis bila instance_key kosong. */
async function ensureRequirement(
    knex: Knex,
    input: { instansiId: string; vendorId: string; typeId: string; instanceKey: string | null; userId: string },
): Promise<string> {
    const q = knex('vendor_requirement').where({
        vendor_id: input.vendorId,
        vendor_requirement_type_id: input.typeId,
    });
    if (input.instanceKey) q.andWhere({ instance_key: input.instanceKey });
    else q.whereNull('instance_key');
    const existing = (await q.first()) as { vendor_requirement_id?: string } | undefined;
    if (existing?.vendor_requirement_id) return existing.vendor_requirement_id;
    const id = randomUUID();
    await knex('vendor_requirement').insert({
        vendor_requirement_id: id,
        instansi_id: input.instansiId,
        vendor_id: input.vendorId,
        vendor_requirement_type_id: input.typeId,
        instance_key: input.instanceKey,
        created_by: input.userId,
        updated_by: input.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    return id;
}

/** Kode jenis katalog ke kategori dokumen yang sudah ada. */
const KODE_KATEGORI: Record<string, string> = {
    NIB: 'nib',
    AKTA_PENDIRIAN: 'akta',
    AKTA_PERUBAHAN: 'akta',
    AKTA_AHU: 'akta',
    IZIN: 'izin',
    LAP_PAJAK: 'pajak',
    LAP_KEUANGAN: 'keuangan',
    LAP_KEUANGAN_AUDIT: 'keuangan',
    LAP_KEUANGAN_NONAUDIT: 'keuangan',
};

/** Kategori berkas lama dari kode jenis katalog. */
export function kategoriForTypeKode(kode: string): string | null {
    return KODE_KATEGORI[kode] ?? null;
}

/** Mulai alur tinjauan bila belum ada yang berjalan. Kegagalan konfigurasi tidak menggagalkan unggahan. */
async function ensureComplianceWorkflow(knex: Knex, ctx: EprocCtx, input: { instansiId: string; vendorId: string }): Promise<void> {
    if (!(await knex.schema.hasTable(WF_TABLE.instances))) return;
    const running = await knex(WF_TABLE.instances)
        .where({
            instansi_id: input.instansiId,
            entity_type: 'VENDOR_COMPLIANCE',
            entity_id: input.vendorId,
            status: 'RUNNING',
        })
        .first();
    if (running) return;
    try {
        await startApproval(knex, ctx, {
            tipeDokumen: 'vendor_compliance',
            dokumenId: input.vendorId,
            snapshot: { vendor_id: input.vendorId },
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const skip =
            msg.includes(WF_MSG.NO_DEFINITION) ||
            msg.includes(WF_MSG.NO_PUBLISHED) ||
            msg.includes(WF_MSG.ACTIVE_EXISTS) ||
            msg.includes(WF_MSG.ASSIGNEE_MISSING);
        if (!skip) throw err;
    }
}

/**
 * Unggahan penawaran untuk syarat profil-atau-unggah menjadi versi pending_review di repository.
 * Unggahan tender murni tidak masuk profil.
 */
export async function createPendingVersionFromBid(
    knex: Knex,
    ctx: EprocCtx,
    input: { instansiId: string; vendorId: string; tenderRequirementTypeId: string; url: string; nama: string | null },
): Promise<string | null> {
    if (!(await knex.schema.hasTable('tender_requirement_type'))) return null;
    if (!(await knex.schema.hasColumn('vendor_dokumen', 'review_status'))) return null;
    const tender = (await knex('tender_requirement_type')
        .where({ tender_requirement_type_id: input.tenderRequirementTypeId, instansi_id: input.instansiId })
        .first()) as { source_mode?: string; nama?: string } | undefined;
    if (!tender || tender.source_mode !== 'profile_or_upload') return null;
    const map = (await knex('tender_requirement_vendor_map as m')
        .join('vendor_requirement_type as v', 'v.vendor_requirement_type_id', 'm.vendor_requirement_type_id')
        .where({ 'm.tender_requirement_type_id': input.tenderRequirementTypeId, 'm.instansi_id': input.instansiId })
        .orderBy('m.match_operator', 'asc')
        .first('v.vendor_requirement_type_id', 'v.kode', 'v.nama', 'v.is_repeatable')) as
        | { vendor_requirement_type_id: string; kode: string; nama: string; is_repeatable: boolean }
        | undefined;
    if (!map) return null;
    const docId = randomUUID();
    const reqId = await ensureRequirement(knex, {
        instansiId: input.instansiId,
        vendorId: input.vendorId,
        typeId: map.vendor_requirement_type_id,
        instanceKey: map.is_repeatable ? docId : null,
        userId: ctx.userId,
    });
    const maxRow = (await knex('vendor_dokumen').where({ vendor_requirement_id: reqId }).max({ v: 'versi' }).first()) as
        | { v?: string | number | null }
        | undefined;
    const nextVersi = Number(maxRow?.v ?? 0) + 1;
    await knex('vendor_dokumen').insert({
        vendor_dokumen_id: docId,
        instansi_id: input.instansiId,
        vendor_id: input.vendorId,
        vendor_dokumen_kategori: KODE_KATEGORI[map.kode] ?? 'izin',
        vendor_dokumen_jenis: String(input.nama || map.nama || tender.nama || 'Dokumen').slice(0, 64),
        vendor_dokumen_url: input.url,
        vendor_requirement_id: reqId,
        requirement_type_id: map.vendor_requirement_type_id,
        versi: Number.isFinite(nextVersi) && nextVersi > 0 ? nextVersi : 1,
        review_status: 'pending_review',
        sumber: 'bidding',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    await pointRequirementAtVersion(knex, {
        vendor_requirement_id: reqId,
        vendor_dokumen_id: docId,
        review_status: 'pending_review',
    });
    await writeAudit(knex, {
        tenantId: input.instansiId,
        entity: 'vendor_dokumen',
        id: docId,
        action: 'versi_baru',
        after: { sumber: 'bidding', review_status: 'pending_review', requirement: map.kode },
        userId: ctx.userId,
    });
    await ensureComplianceWorkflow(knex, ctx, { instansiId: input.instansiId, vendorId: input.vendorId });
    return docId;
}

/** Versi yang sudah dirujuk penawaran atau pengajuan tidak boleh ditimpa atau dihapus. */
export async function dokumenIsReferenced(knex: Knex, dokumenId: string): Promise<boolean> {
    if (await knex.schema.hasTable('paket_apply_dokumen')) {
        const hit = await knex('paket_apply_dokumen').where({ vendor_dokumen_id: dokumenId }).first();
        if (hit) return true;
    }
    if (
        (await knex.schema.hasTable('bidding_submission_dokumen')) &&
        (await knex.schema.hasColumn('bidding_submission_dokumen', 'vendor_dokumen_id'))
    ) {
        const hit = await knex('bidding_submission_dokumen').where({ vendor_dokumen_id: dokumenId }).first();
        if (hit) return true;
    }
    return false;
}

/** Draft yang belum dirujuk boleh diubah di tempat. Selain itu buat versi baru. */
export function shouldForkVersion(status: unknown, referenced: boolean): boolean {
    const s = String(status ?? 'draft');
    if (referenced) return true;
    return s === 'pending_review' || s === 'approved' || s === 'rejected';
}

/** Salin baris lama menjadi versi berikutnya. Pengadaan langsung disetujui. */
export async function forkDokumenVersion(
    knex: Knex,
    before: Record<string, unknown>,
    patch: Record<string, unknown>,
    ownData: boolean,
    userId: string,
): Promise<string> {
    const id = randomUUID();
    const status = initialReviewStatus(ownData);
    const next: Record<string, unknown> = {
        ...before,
        ...patch,
        vendor_dokumen_id: id,
        versi: Number(before.versi ?? 1) + 1,
        review_status: status,
        sumber: versionSource(ownData),
        created_by: userId,
        updated_by: userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    };
    delete next.vendor_dokumen_review_id;
    await knex('vendor_dokumen').insert(next);
    await pointRequirementAtVersion(knex, {
        vendor_requirement_id: next.vendor_requirement_id,
        vendor_dokumen_id: id,
        review_status: status,
    });
    return id;
}

/** Tolak hapus bila versi sudah disetujui, sedang ditinjau, atau dirujuk. */
export async function assertDokumenDeletable(knex: Knex, row: Record<string, unknown>): Promise<void> {
    const id = String(row.vendor_dokumen_id ?? '');
    const status = String(row.review_status ?? '');
    if (status === 'approved' || status === 'pending_review' || (await dokumenIsReferenced(knex, id))) {
        throw errValidate('Versi dokumen ini tidak dapat dihapus karena sudah dipakai atau sedang ditinjau.');
    }
}

/** Naikkan draf ke menunggu tinjauan dan buka alur bila belum berjalan. */
export async function promoteDokumenAndStartReview(
    knex: Knex,
    ctx: EprocCtx,
    input: { instansiId: string; vendorId: string },
): Promise<void> {
    if (await knex.schema.hasColumn('vendor_dokumen', 'review_status')) {
        await knex('vendor_dokumen')
            .where({ vendor_id: input.vendorId, instansi_id: input.instansiId })
            .whereIn('review_status', ['draft', 'revision_required'])
            .update({ review_status: 'pending_review', updated_by: ctx.userId, updated_at: knex.fn.now() });
    }
    if (!(await knex.schema.hasTable(WF_TABLE.instances))) return;
    const running = await knex(WF_TABLE.instances)
        .where({
            instansi_id: input.instansiId,
            entity_type: 'VENDOR_COMPLIANCE',
            entity_id: input.vendorId,
            status: 'RUNNING',
        })
        .first();
    if (running) return;
    try {
        await startApproval(knex, ctx, {
            tipeDokumen: 'vendor_compliance',
            dokumenId: input.vendorId,
            snapshot: { vendor_id: input.vendorId },
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        const skip =
            msg.includes(WF_MSG.NO_DEFINITION) ||
            msg.includes(WF_MSG.NO_PUBLISHED) ||
            msg.includes(WF_MSG.ACTIVE_EXISTS) ||
            msg.includes(WF_MSG.ASSIGNEE_MISSING);
        if (!skip) throw err;
    }
}

/** Satu-satunya penulis status versi: setuju, revisi, atau tolak. */
export async function decideVendorDokumenReview(
    knex: Knex,
    ctx: EprocCtx,
    input: { instansiId: string; vendorDokumenId: string; decision: string; notes: string },
): Promise<void> {
    const decision = assertReviewDecision(input.decision, input.notes);
    const row = (await knex('vendor_dokumen').where({ vendor_dokumen_id: input.vendorDokumenId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!row) throw errValidate('Dokumen tidak ditemukan.');
    const status = reviewStatusFor(decision);
    await knex('vendor_dokumen').where({ vendor_dokumen_id: input.vendorDokumenId }).update({
        review_status: status,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    });
    if (await knex.schema.hasTable('vendor_dokumen_review')) {
        await knex('vendor_dokumen_review').insert({
            vendor_dokumen_review_id: randomUUID(),
            instansi_id: input.instansiId,
            vendor_dokumen_id: input.vendorDokumenId,
            keputusan: decision,
            catatan: input.notes.trim() || null,
            reviewer_user_id: ctx.userId,
            decided_at: knex.fn.now(),
        });
    }
    if (status === 'approved') {
        await pointRequirementAtVersion(knex, {
            vendor_requirement_id: row.vendor_requirement_id,
            vendor_dokumen_id: input.vendorDokumenId,
            review_status: 'approved',
        });
    }
    await writeAudit(knex, {
        tenantId: input.instansiId,
        entity: 'vendor_dokumen',
        id: input.vendorDokumenId,
        action: 'review',
        before: { review_status: row.review_status },
        after: { review_status: status, catatan: input.notes },
        userId: ctx.userId,
    });
}

/** Aktivasi pertama ditolak bila persen terverifikasi atau item kritis belum cukup. */
export async function assertFirstActivationAllowed(
    knex: Knex,
    input: { instansiId: string; vendorId: string; minimum: number },
): Promise<void> {
    if (!(await knex.schema.hasTable('vendor_requirement_type'))) return;
    const vendor = (await knex('vendor').where({ vendor_id: input.vendorId }).first()) as
        | { vendor_npwp?: string }
        | undefined;
    const npwpOk = String(vendor?.vendor_npwp ?? '').replace(/\D/g, '').length >= 15;
    const types = (await knex('vendor_requirement_type').where({
        instansi_id: input.instansiId,
        is_active: true,
    })) as Array<Record<string, unknown>>;
    const reqs = (await knex.schema.hasTable('vendor_requirement'))
        ? ((await knex('vendor_requirement').where({ vendor_id: input.vendorId })) as Array<Record<string, unknown>>)
        : [];
    const items = [];
    for (const type of types) {
        const typeId = String(type.vendor_requirement_type_id);
        const mine = reqs.filter((r) => String(r.vendor_requirement_type_id) === typeId);
        let approved = false;
        for (const req of mine) {
            const vid = String(req.approved_version_id ?? '');
            if (!vid) continue;
            const doc = (await knex('vendor_dokumen').where({ vendor_dokumen_id: vid }).first()) as
                | { vendor_dokumen_berlaku_sampai?: string | null; review_status?: string }
                | undefined;
            if (!doc || doc.review_status !== 'approved') continue;
            const until = doc.vendor_dokumen_berlaku_sampai ? new Date(doc.vendor_dokumen_berlaku_sampai) : null;
            if (until && !Number.isNaN(until.getTime()) && until.getTime() < Date.now()) continue;
            approved = true;
        }
        if (!approved && String(type.kode) === 'NPWP' && String(type.input_type) === 'form') approved = npwpOk;
        items.push({
            kode: String(type.kode),
            weight: Number(type.default_weight ?? 1),
            counted: Boolean(type.is_counted),
            critical: Boolean(type.is_critical),
            applicable: true,
            approvedUsable: approved,
        });
    }
    const result = verifiedCompletion(items);
    const reason = activationBlocked(result.percent, input.minimum, result.criticalMissing);
    if (reason) throw errValidate(reason);
}

/** Selesaikan langkah alur, lalu ubah status penyedia hanya pada aktivasi pertama yang lolos ambang. */
export async function completeVendorComplianceStep(
    knex: Knex,
    ctx: EprocCtx,
    input: {
        instansiId: string;
        vendorId: string;
        taskId: string;
        decision: string;
        notes: string;
        minimum: number;
        userJabatanId?: string | null;
    },
): Promise<{ vendor_status: string }> {
    const decision = String(input.decision ?? '').trim().toLowerCase();
    if ((decision === 'tolak' || decision === 'kembali' || decision === 'reject') && input.notes.trim() === '') {
        throw errValidate('Catatan wajib diisi.');
    }
    const vendor = (await knex('vendor').where({ vendor_id: input.vendorId, instansi_id: input.instansiId }).first()) as
        | { vendor_status?: string }
        | undefined;
    if (!vendor) throw errValidate('Penyedia tidak ditemukan.');
    const wasActive = String(vendor.vendor_status) === 'active';
    const result = await completeTask(knex, ctx, {
        task_id: input.taskId,
        decision: decision === 'tolak' || decision === 'reject' ? 'REJECT' : decision === 'kembali' ? 'RETURN_FOR_REVISION' : 'VERIFY',
        comment: input.notes.trim() || null,
        actor_id: ctx.userId,
        user_jabatan_id: input.userJabatanId ?? null,
    });
    let next = String(vendor.vendor_status ?? 'pending');
    if (!wasActive && (result.outcome === 'APPROVED' || result.outcome === 'VERIFIED')) {
        await assertFirstActivationAllowed(knex, {
            instansiId: input.instansiId,
            vendorId: input.vendorId,
            minimum: input.minimum,
        });
        next = 'active';
    } else if (!wasActive && (result.instance_status === 'REJECTED' || result.outcome === 'REJECTED')) {
        next = 'rejected';
    } else if (!wasActive && result.instance_status === 'WAITING_REVISION') {
        next = 'draft';
    }
    if (next !== String(vendor.vendor_status)) {
        await knex('vendor').where({ vendor_id: input.vendorId }).update({
            vendor_status: next,
            approved_by: next === 'active' ? ctx.userId : null,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    }
    return { vendor_status: next };
}

/** Verifikasi di tender menulis status versi yang sama hanya bila aktor memegang tugas tinjauan. */
export async function reviewFromTenderIfTaskHolder(
    knex: Knex,
    ctx: EprocCtx,
    input: { instansiId: string; vendorDokumenId: string; status: string; notes: string },
): Promise<void> {
    if (!input.vendorDokumenId || !(await knex.schema.hasTable(WF_TABLE.tasks))) return;
    const doc = (await knex('vendor_dokumen').where({ vendor_dokumen_id: input.vendorDokumenId }).first('vendor_id')) as
        | { vendor_id?: string }
        | undefined;
    if (!doc?.vendor_id) return;
    const task = await knex(`${WF_TABLE.tasks} as t`)
        .join(`${WF_TABLE.instances} as i`, 'i.id', 't.instance_id')
        .where({
            'i.instansi_id': input.instansiId,
            'i.entity_type': 'VENDOR_COMPLIANCE',
            'i.entity_id': doc.vendor_id,
            'i.status': 'RUNNING',
            't.assigned_user_id': ctx.userId,
        })
        .whereIn('t.status', ['OPEN', 'CLAIMED'])
        .first('t.id');
    if (!task) return;
    const decision = input.status === 'terverifikasi' ? 'approve' : input.status === 'ditolak' ? 'revision' : '';
    if (!decision) return;
    await decideVendorDokumenReview(knex, ctx, {
        instansiId: input.instansiId,
        vendorDokumenId: input.vendorDokumenId,
        decision,
        notes: input.notes,
    });
}
