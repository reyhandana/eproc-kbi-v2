import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { errValidate } from './fwUserFacingErrors.js';
import type { EprocCtx } from './eprocTenant.js';
import { completeTask } from './eprocWorkflowEngine.js';
import { WF_TABLE, WF_MSG } from './eprocWorkflowTypes.js';
import {
    assertReviewDecision,
    activationBlocked,
    aktivasiDitahanWajib,
    evaluateOnboarding,
    parsePeriodKey,
    requirementInstanceKey,
    resolveBerlakuTipe,
    reviewStatusFor,
    type KelengkapanCatalogRow,
    type KelengkapanDoc,
    type KelengkapanFacts,
    type OnboardingEvaluation,
} from './eprocVendorRequirementRules.js';

/** Kategori dokumen lama ke kode jenis katalog. */
const KATEGORI_KODE: Record<string, string> = {
    nib: 'NIB',
    akta: 'AKTA_PENDIRIAN',
    izin: 'IZIN',
    pajak: 'LAP_PAJAK',
    keuangan: 'LAP_KEUANGAN',
    ktp: 'KTP',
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
    let validityType = 'NONE';
    if (typeId) {
        const picked = (await knex('vendor_requirement_type')
            .where({ vendor_requirement_type_id: typeId, instansi_id: input.instansiId })
            .first('vendor_requirement_type_id', 'is_repeatable', 'validity_type')) as
            | { vendor_requirement_type_id?: string; is_repeatable?: boolean; validity_type?: string }
            | undefined;
        if (!picked?.vendor_requirement_type_id) return;
        typeId = picked.vendor_requirement_type_id;
        repeatable = Boolean(picked.is_repeatable);
        validityType = String(picked.validity_type ?? 'NONE');
    } else {
        const kode = KATEGORI_KODE[input.kategori];
        if (!kode) return;
        const type = (await knex('vendor_requirement_type')
            .where({ instansi_id: input.instansiId, kode })
            .first('vendor_requirement_type_id', 'is_repeatable', 'validity_type')) as
            | { vendor_requirement_type_id?: string; is_repeatable?: boolean; validity_type?: string }
            | undefined;
        if (!type?.vendor_requirement_type_id) return;
        typeId = type.vendor_requirement_type_id;
        repeatable = Boolean(type.is_repeatable);
        validityType = String(type.validity_type ?? 'NONE');
    }
    const docId = String(row.vendor_dokumen_id ?? '');
    const periodKey = parsePeriodKey(row.period_key) ?? parsePeriodKey(row.vendor_dokumen_keterangan);
    const reqId = await ensureRequirement(knex, {
        instansiId: input.instansiId,
        vendorId: input.vendorId,
        typeId,
        instanceKey: requirementInstanceKey(validityType, repeatable, docId, periodKey),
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
    KTP: 'ktp',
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
            instansi_id: input.instansiId,
            snapshot: { vendor_id: input.vendorId },
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // Akun penyedia tidak punya jabatan internal; pengajuan tetap jalan bila alur tidak bisa dibuka.
        const skip =
            msg.includes(WF_MSG.NO_DEFINITION) ||
            msg.includes(WF_MSG.NO_PUBLISHED) ||
            msg.includes(WF_MSG.ACTIVE_EXISTS) ||
            msg.includes(WF_MSG.ASSIGNEE_MISSING) ||
            msg.includes('penempatan jabatan aktif');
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
    input: { instansiId: string; vendorId: string; tenderRequirementTypeId: string; url: string; nama: string | null; periodKey?: string | null },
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
        .first('v.vendor_requirement_type_id', 'v.kode', 'v.nama', 'v.is_repeatable', 'v.validity_type')) as
        | { vendor_requirement_type_id: string; kode: string; nama: string; is_repeatable: boolean; validity_type?: string }
        | undefined;
    if (!map) return null;
    const docId = randomUUID();
    const reqId = await ensureRequirement(knex, {
        instansiId: input.instansiId,
        vendorId: input.vendorId,
        typeId: map.vendor_requirement_type_id,
        instanceKey: requirementInstanceKey(String(map.validity_type ?? 'NONE'), Boolean(map.is_repeatable), docId, input.periodKey ?? null),
        userId: ctx.userId,
    });
    const maxRow = (await knex('vendor_dokumen').where({ vendor_requirement_id: reqId }).max({ v: 'versi' }).first()) as
        | { v?: string | number | null }
        | undefined;
    const nextVersi = Number(maxRow?.v ?? 0) + 1;
    const bidRow: Record<string, unknown> = {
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
    };
    const periodKey = parsePeriodKey(input.periodKey);
    if (periodKey && (await knex.schema.hasColumn('vendor_dokumen', 'period_key'))) bidRow.period_key = periodKey;
    await knex('vendor_dokumen').insert(bidRow);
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
            instansi_id: input.instansiId,
            snapshot: { vendor_id: input.vendorId },
        });
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        // Akun penyedia tidak punya jabatan internal; pengajuan tetap jalan bila alur tidak bisa dibuka.
        const skip =
            msg.includes(WF_MSG.NO_DEFINITION) ||
            msg.includes(WF_MSG.NO_PUBLISHED) ||
            msg.includes(WF_MSG.ACTIVE_EXISTS) ||
            msg.includes(WF_MSG.ASSIGNEE_MISSING) ||
            msg.includes('penempatan jabatan aktif');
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

/** Satu baris katalog database menjadi baris mesin. */
function catalogFromDb(row: Record<string, unknown>): KelengkapanCatalogRow {
    const kode = String(row.kode ?? '');
    return {
        kode,
        nama: String(row.nama ?? kode),
        groupKode: String(row.group_kode ?? 'LEGAL'),
        inputType: String(row.input_type ?? 'form'),
        validityType: String(row.validity_type ?? 'NONE'),
        berlakuTipe: resolveBerlakuTipe(kode, row.berlaku_tipe),
        // Izin wajib minimal satu. Flag katalog yang masih mati tetap dihitung wajib.
        onboarding: kode === 'IZIN' || Boolean(row.is_onboarding_required),
        counted: row.is_counted !== false,
        critical: Boolean(row.is_critical),
        perluReview: row.perlu_review !== false && String(row.input_type ?? '') !== 'form',
        active: row.is_active !== false,
        profileMinCount: Number(row.profile_min_count ?? 0) || 0,
    };
}

/** Evaluasi onboarding satu penyedia dari katalog dan data yang tersimpan. */
export async function loadOnboardingEvaluation(
    knex: Knex,
    input: { instansiId: string; vendorId: string },
): Promise<OnboardingEvaluation> {
    const emptyFacts: KelengkapanFacts = {
        vendorTipe: 'badan',
        nama: '',
        npwp: '',
        hasKategori: false,
        email: '',
        telp: '',
        hasBidang: false,
        picOk: false,
        alamatOk: false,
        pengurusOk: false,
        kbliCount: 0,
        hasNib: false,
        bankCount: 0,
        pengalamanCount: 0,
    };
    if (!(await knex.schema.hasTable('vendor_requirement_type'))) {
        return evaluateOnboarding([], emptyFacts, []);
    }
    const vendor = (await knex('vendor').where({ vendor_id: input.vendorId }).first()) as Record<string, unknown> | undefined;
    const detail = (await knex.schema.hasTable('vendor_detail'))
        ? ((await knex('vendor_detail').where({ vendor_id: input.vendorId }).first()) as Record<string, unknown> | undefined)
        : undefined;
    const hasBerlaku = await knex.schema.hasColumn('vendor_requirement_type', 'berlaku_tipe');
    const typeCols = [
        't.kode',
        't.nama',
        't.input_type',
        't.validity_type',
        't.is_onboarding_required',
        't.is_counted',
        't.is_critical',
        't.perlu_review',
        't.is_active',
        'g.kode as group_kode',
    ];
    if (hasBerlaku) typeCols.push('t.berlaku_tipe');
    if (await knex.schema.hasColumn('vendor_requirement_type', 'profile_min_count')) {
        typeCols.push('t.profile_min_count');
    }
    const types = (await knex('vendor_requirement_type as t')
        .leftJoin('vendor_requirement_group as g', 'g.vendor_requirement_group_id', 't.vendor_requirement_group_id')
        .where({ 't.instansi_id': input.instansiId, 't.is_active': true })
        .select(typeCols)) as Record<string, unknown>[];
    const hasPeriod = await knex.schema.hasColumn('vendor_dokumen', 'period_key');
    const canJoinType = await knex.schema.hasColumn('vendor_dokumen', 'requirement_type_id');
    const docQuery = knex('vendor_dokumen as d').where('d.vendor_id', input.vendorId);
    const docRows = (
        canJoinType
            ? await docQuery
                  .leftJoin('vendor_requirement_type as t', 't.vendor_requirement_type_id', 'd.requirement_type_id')
                  .select('d.*', 't.kode as jenis_kode')
            : await docQuery.select('d.*')
    ) as Record<string, unknown>[];
    const docs: KelengkapanDoc[] = docRows.map((row) => ({
        kode: String(row.jenis_kode ?? ''),
        kategori: String(row.vendor_dokumen_kategori ?? ''),
        periodKey: hasPeriod ? parsePeriodKey(row.period_key) ?? parsePeriodKey(row.vendor_dokumen_keterangan) : parsePeriodKey(row.vendor_dokumen_keterangan),
        nomor: String(row.vendor_dokumen_nomor ?? '') || null,
        hasFile: String(row.vendor_dokumen_url ?? '').trim() !== '',
        reviewStatus: String(row.review_status ?? 'draft'),
        berlakuSampai: row.vendor_dokumen_berlaku_sampai ? String(row.vendor_dokumen_berlaku_sampai).slice(0, 10) : null,
        approvedVersion: String(row.review_status ?? '') === 'approved',
        hasRequirementType: Boolean(row.requirement_type_id),
    }));
    const users = (await knex.schema.hasTable('vendor_user'))
        ? ((await knex('vendor_user as vu')
              .join('fw_users as u', 'u.user_id', 'vu.user_id')
              .where('vu.vendor_id', input.vendorId)
              .select('u.nama', 'u.email', 'u.no_hp')) as Record<string, unknown>[])
        : [];
    const alamat = (await knex.schema.hasTable('vendor_alamat'))
        ? ((await knex('vendor_alamat').where({ vendor_id: input.vendorId })) as Record<string, unknown>[])
        : [];
    const pengurus = (await knex.schema.hasTable('vendor_pengurus'))
        ? ((await knex('vendor_pengurus').where({ vendor_id: input.vendorId }).select('nama')) as Record<string, unknown>[])
        : [];
    const bankCount = (await knex.schema.hasTable('vendor_bank'))
        ? Number(
              (
                  (await knex('vendor_bank').where({ vendor_id: input.vendorId }).count({ c: '*' }).first()) as
                      | { c?: unknown }
                      | undefined
              )?.c ?? 0,
          )
        : 0;
    const pengalamanCount = (await knex.schema.hasTable('vendor_pengalaman'))
        ? Number(
              (
                  (await knex('vendor_pengalaman').where({ vendor_id: input.vendorId }).count({ c: '*' }).first()) as
                      | { c?: unknown }
                      | undefined
              )?.c ?? 0,
          )
        : 0;
    const kantor = alamat.find((row) => ['kantor', 'utama'].includes(String(row.vendor_alamat_tipe ?? ''))) ?? alamat[0];
    const kbli = detail?.vendor_kbli;
    const kbliCount = Array.isArray(kbli) ? kbli.filter((item) => String(item ?? '').trim() !== '').length : 0;
    const kategori = vendor?.vendor_kategori;
    const facts: KelengkapanFacts = {
        vendorTipe: String(vendor?.vendor_tipe ?? 'badan') === 'perorangan' ? 'perorangan' : 'badan',
        nama: String(vendor?.vendor_nama ?? ''),
        npwp: String(vendor?.vendor_npwp ?? ''),
        hasKategori: Array.isArray(kategori) ? kategori.length > 0 : String(kategori ?? '').trim() !== '',
        email: String(vendor?.vendor_email ?? ''),
        telp: String(vendor?.vendor_telp ?? ''),
        hasBidang: String(detail?.vendor_bidang_usaha ?? '').trim() !== '',
        picOk: users.some((row) => String(row.nama ?? '').trim() && (String(row.email ?? '').trim() || String(row.no_hp ?? '').trim())),
        alamatOk: Boolean(
            kantor &&
                String(kantor.jalan ?? '').trim() &&
                String(kantor.provinsi ?? '').trim() &&
                (String(kantor.kabupaten ?? '').trim() || String(kantor.kota ?? '').trim()),
        ),
        pengurusOk: pengurus.some((row) => String(row.nama ?? '').trim()),
        kbliCount,
        hasNib: docs.some((doc) => (doc.kode === 'NIB' || doc.kategori === 'nib') && /^\d{13}$/.test(String(doc.nomor ?? '')) && doc.hasFile),
        bankCount,
        pengalamanCount,
    };
    return evaluateOnboarding(types.map(catalogFromDb), facts, docs);
}

/** Aktivasi ditolak bila masih ada kelengkapan wajib yang belum disetujui. */
export async function assertSemuaWajibDisetujui(
    knex: Knex,
    input: { instansiId: string; vendorId: string },
): Promise<void> {
    if (!(await knex.schema.hasTable('vendor_requirement_type'))) return;
    const result = await loadOnboardingEvaluation(knex, input);
    const reason = aktivasiDitahanWajib(result);
    if (reason) throw errValidate(reason);
}

/** Aktivasi pertama ditolak bila persen terverifikasi atau item kritis belum cukup. */
export async function assertFirstActivationAllowed(
    knex: Knex,
    input: { instansiId: string; vendorId: string; minimum: number },
): Promise<void> {
    if (!(await knex.schema.hasTable('vendor_requirement_type'))) return;
    const result = await loadOnboardingEvaluation(knex, input);
    const percent = result.verifiedPercent ?? 0;
    const reason = activationBlocked(percent, input.minimum, result.criticalMissing);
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
    let pengajuan: string | null = null;
    if (!wasActive && (result.outcome === 'APPROVED' || result.outcome === 'VERIFIED')) {
        await assertSemuaWajibDisetujui(knex, {
            instansiId: input.instansiId,
            vendorId: input.vendorId,
        });
        next = 'active';
        pengajuan = 'disetujui';
    } else if (!wasActive && (result.instance_status === 'REJECTED' || result.outcome === 'REJECTED')) {
        next = 'pending';
        pengajuan = 'ditolak';
    } else if (!wasActive && result.instance_status === 'WAITING_REVISION') {
        next = 'pending';
        pengajuan = 'dikembalikan';
    }
    if (pengajuan) {
        await knex('vendor').where({ vendor_id: input.vendorId }).update({
            vendor_status: next,
            approved_by: next === 'active' ? ctx.userId : null,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
            ...(await knex.schema.hasColumn('vendor', 'vendor_pengajuan_status')
                ? { vendor_pengajuan_status: pengajuan }
                : {}),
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
