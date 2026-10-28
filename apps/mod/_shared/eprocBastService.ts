import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { loadFlags } from './eprocFlags.js';
import { startApproval } from './eprocApproval.js';
import { canVendorAccessContract } from './eprocContractHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { isVendorActor, requireOwnVendorId } from './eprocTahapContext.js';
import { type EprocCtx } from './eprocTenant.js';
import { getActorInstansiId } from './eprocStruktur.js';
import { resolveVendorInstansiId } from './eprocVendorHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';
import {
    BAST_MSG,
    assertBastTransition,
    assertHandoverTransition,
    bastNeedsAcceptedHandover,
    canAcceptHandover,
    canDecideBast,
    createsNewBastDocument,
    handoverStatusForHasil,
    isBastCheckViolation,
    isBastDocumentLocked,
    isBastFkViolation,
    isBastUniqueViolation,
    parseBastUuid,
    parseFindingDue,
    parseNonNegativeQty,
    requireBastText,
    requireBastUuid,
    resolveBastJenis,
    resolveBastJenisFilter,
    resolveBastLingkup,
    resolveBastSort,
    resolveBastStatusFilter,
    resolveFindingStatus,
    resolveFindingTingkat,
    resolveHandoverSort,
    resolveHandoverStatusFilter,
    resolveHandoverStep,
    resolveHandoverTipe,
    resolveHandoverTipeFilter,
    resolveInspectionHasil,
    shouldCompleteContractOnApprove,
    type BastJenis,
    type BastLingkup,
    type HandoverStatus,
} from './eprocBastHelpers.js';

/** Konteks pemanggil handler modul. */
export type BastActorCtx = {
    userId: string;
    user: Record<string, unknown>;
    moduleId?: string;
};

/** Kolom perluasan BAST (skrip 277). */
type BastShape = {
    jenis: boolean;
    lingkup: boolean;
    nomor: boolean;
    handover: boolean;
    terkunci: boolean;
    versi: boolean;
};

/** Satu baris lingkup yang diminta pada serah terima. */
type HandoverItemInput = {
    contract_item_id: string | null;
    contract_milestone_id: string | null;
    qty_minta: number | null;
};

/** Instansi actor untuk baris BAST/handover (`instansi_id`). */
async function instansiOf(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown> = {},
): Promise<string> {
    if (await isVendorActor(knex, ctx.userId)) {
        return resolveVendorInstansiId(knex, ctx.userId);
    }
    const prefer = String(params.instansi_id ?? '').trim();
    const instansiId = await getActorInstansiId(knex, ctx.userId, {
        prefer_instansi_id: prefer !== '' ? prefer : null,
    });
    if (!instansiId) {
        throw errValidate(BAST_MSG.TENANT);
    }
    return instansiId;
}

/** Pastikan tabel ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(BAST_MSG.NOT_AVAILABLE);
    }
}

/** Kolom perluasan yang sudah ada di tabel bast. */
async function bastShape(knex: Knex): Promise<BastShape> {
    const [jenis, lingkup, nomor, handover, terkunci, versi] = await Promise.all([
        knex.schema.hasColumn('bast', 'bast_jenis'),
        knex.schema.hasColumn('bast', 'bast_lingkup'),
        knex.schema.hasColumn('bast', 'bast_nomor'),
        knex.schema.hasColumn('bast', 'handover_request_id'),
        knex.schema.hasColumn('bast', 'bast_terkunci'),
        knex.schema.hasColumn('bast', 'bast_versi'),
    ]);
    return { jenis, lingkup, nomor, handover, terkunci, versi };
}

/** Ubah pelanggaran unik/CHECK menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isBastUniqueViolation(err)) {
        throw errValidate(BAST_MSG.UNIQUE_CONFLICT);
    }
    if (isBastCheckViolation(err)) {
        throw errValidate(BAST_MSG.CHECK_FAILED);
    }
    if (isBastFkViolation(err)) {
        throw errValidate(BAST_MSG.REF_NOT_FOUND);
    }
    throw err;
}

/** Jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: BastActorCtx,
    tenantId: string,
    id: string,
    action: string,
    before?: unknown,
    after?: unknown,
    entity = 'bast',
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Notifikasi non-kritis. */
async function notifySafe(
    knex: Knex,
    params: {
        user_id: string;
        judul: string;
        pesan?: string;
        entity_id?: string;
        entity_type?: string;
    },
): Promise<void> {
    try {
        await eprocNotify(knex, {
            user_id: params.user_id,
            jenis: 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'contract-bast',
            entity_type: params.entity_type ?? 'bast',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Beri tahu PIC aktif paket. */
async function notifyPics(
    knex: Knex,
    instansiId: string,
    paketId: string,
    exceptUserId: string,
    judul: string,
    pesan: string,
    entityId: string,
    entityType = 'bast',
): Promise<void> {
    if (!paketId || !(await knex.schema.hasTable('pic'))) {
        return;
    }
    const pics = await knex('pic')
        .where({ paket_id: paketId, instansi_id: instansiId, pic_status: 'aktif' })
        .select('user_id');
    for (const pic of pics as { user_id: string }[]) {
        if (pic.user_id && pic.user_id !== exceptUserId) {
            await notifySafe(knex, {
                user_id: pic.user_id,
                judul,
                pesan,
                entity_id: entityId,
                entity_type: entityType,
            });
        }
    }
}

/**
 * Vendor murni dibatasi kontraknya sendiri.
 * Null = staf (bukan aktor penyedia murni).
 */
async function vendorScope(knex: Knex, ctx: BastActorCtx): Promise<string | null> {
    if (!(await isVendorActor(knex, ctx.userId))) {
        return null;
    }
    return requireOwnVendorId(knex, ctx.userId, BAST_MSG.VENDOR_UNLINKED);
}

/** Ambil kontrak tenant; penyedia hanya kontrak miliknya. */
async function fetchContract(
    knex: Knex,
    instansiId: string,
    contractId: string,
    vendorId: string | null,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'contract');
    const row = await knex('contract')
        .where({ contract_id: contractId, instansi_id: instansiId })
        .first();
    if (!row) {
        throw errValidate(BAST_MSG.CONTRACT_NOT_FOUND);
    }
    const contract = row as Record<string, unknown>;
    if (vendorId && !canVendorAccessContract(vendorId, String(contract.vendor_id ?? ''))) {
        throw errValidate(BAST_MSG.CONTRACT_NOT_FOUND);
    }
    return contract;
}

/** Daftar BAST berpaginasi, filter kontrak / status / jenis. */
export async function bastList(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'bast');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await vendorScope(knex, ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = resolveBastStatusFilter(params.bast_status ?? params.status);
    const jenis = resolveBastJenisFilter(params.bast_jenis ?? params.jenis);
    const contractId = parseBastUuid(params.contract_id, BAST_MSG.REQUIRED_FIELD);
    const paketId = parseBastUuid(params.paket_id, BAST_MSG.REQUIRED_FIELD);
    const shape = await bastShape(knex);
    const sort = resolveBastSort(params.sort_field, params.sort_order);
    const sortColumn = !shape.jenis && sort.column === 'b.bast_jenis' ? 'b.created_at' : sort.column;

    let q = knex('bast as b')
        .leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'b.contract_id').andOn('c.instansi_id', '=', 'b.instansi_id');
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id')
        .leftJoin('paket as p', 'p.paket_id', 'c.paket_id')
        .where('b.instansi_id', instansiId);

    if (vendorId) {
        q = q.where('c.vendor_id', vendorId);
    }
    if (contractId) {
        q = q.where('b.contract_id', contractId);
    }
    if (paketId) {
        q = q.where('c.paket_id', paketId);
    }
    if (status) {
        q = q.where('b.bast_status', status);
    }
    if (jenis && shape.jenis) {
        q = q.where('b.bast_jenis', jenis);
    }

    const keywordCols = ['c.contract_nomor', 'v.vendor_nama', 'p.paket_judul'];
    if (shape.nomor) {
        keywordCols.unshift('b.bast_nomor');
    }
    q = applyKeywordIlike(q, keyword, keywordCols);

    const countRow = await q.clone().countDistinct('b.bast_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);

    const selectCols = [
        'b.bast_id',
        'b.contract_id',
        'b.bast_dokumen_url',
        'b.bast_dikirim_pada',
        'b.bast_status',
        'b.bast_pemeriksa_user_id',
        'b.created_at',
        'b.updated_at',
        'c.contract_nomor',
        'c.contract_status',
        'c.paket_id',
        'c.vendor_id',
        'v.vendor_nama',
        'p.paket_judul',
    ];
    if (shape.jenis) {
        selectCols.push('b.bast_jenis');
    }
    if (shape.lingkup) {
        selectCols.push('b.bast_lingkup');
    }
    if (shape.nomor) {
        selectCols.push('b.bast_nomor');
    }
    if (shape.handover) {
        selectCols.push('b.handover_request_id');
    }
    if (shape.terkunci) {
        selectCols.push('b.bast_terkunci');
    }
    if (shape.versi) {
        selectCols.push('b.bast_versi');
    }

    const rows = await q
        .clone()
        .orderBy(sortColumn, sort.dir)
        .offset(offset)
        .limit(limit)
        .select(selectCols);

    return listResponse(rows, total, page, limit);
}

/** Detail satu BAST. */
export async function bastGet(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'bast');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await vendorScope(knex, ctx);
    const bastId = requireBastUuid(params.bast_id, BAST_MSG.NOT_FOUND);
    const shape = await bastShape(knex);

    const row = await knex('bast as b')
        .leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'b.contract_id').andOn('c.instansi_id', '=', 'b.instansi_id');
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id')
        .leftJoin('paket as p', 'p.paket_id', 'c.paket_id')
        .where({ 'b.bast_id': bastId, 'b.instansi_id': instansiId })
        .first();
    if (!row) {
        throw errValidate(BAST_MSG.NOT_FOUND);
    }
    const detail = row as Record<string, unknown>;
    if (vendorId && !canVendorAccessContract(vendorId, String(detail.vendor_id ?? ''))) {
        throw errValidate(BAST_MSG.NOT_FOUND);
    }
    if (!shape.jenis) {
        detail.bast_jenis = 'closure';
    }
    if (shape.handover && detail.handover_request_id) {
        detail.handover = await readHandoverBundle(knex, instansiId, String(detail.handover_request_id));
    }
    return detail;
}

/** Baris draf/ditolak yang masih boleh ditimpa. Selain itu pengajuan membuat BAST baru. */
async function findResubmitTarget(
    knex: Knex,
    instansiId: string,
    contractId: string,
    jenis: BastJenis,
    lingkup: BastLingkup | null,
    shape: BastShape,
): Promise<Record<string, unknown> | undefined> {
    let q = knex('bast').where({ instansi_id: instansiId, contract_id: contractId });
    if (shape.jenis) {
        q = q.where({ bast_jenis: jenis });
    }
    if (shape.lingkup) {
        q = lingkup ? q.where({ bast_lingkup: lingkup }) : q.whereNull('bast_lingkup');
    }
    const rows = (await q.orderBy('created_at', 'desc').limit(30)) as Record<string, unknown>[];
    return rows.find((row) => !createsNewBastDocument(String(row.bast_status ?? ''), row.bast_terkunci));
}

/** Ajukan BAST (baru atau ulang dari draf/ditolak). */
export async function bastSubmit(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'bast');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await vendorScope(knex, ctx);
    const contractId = requireBastUuid(params.contract_id);
    const contract = await fetchContract(knex, instansiId, contractId, vendorId);
    const dokumenUrl = requireBastText(params.bast_dokumen_url, BAST_MSG.DOKUMEN_REQUIRED);
    const jenis = resolveBastJenis(params.bast_jenis);
    const lingkup = resolveBastLingkup(params.bast_lingkup);
    const nomorRaw = String(params.bast_nomor ?? '').trim();
    const nomor = nomorRaw === '' ? null : nomorRaw;
    const pemeriksa =
        params.bast_pemeriksa_user_id != null && String(params.bast_pemeriksa_user_id).trim() !== ''
            ? String(params.bast_pemeriksa_user_id).trim()
            : null;
    const handoverId = parseBastUuid(params.handover_request_id, BAST_MSG.HANDOVER_NOT_FOUND);
    const explicitId = parseBastUuid(params.bast_id, BAST_MSG.NOT_FOUND);
    const shape = await bastShape(knex);
    const now = new Date();
    await assertBastHandover(knex, instansiId, contractId, jenis, handoverId);

    let existing: Record<string, unknown> | undefined;
    if (explicitId) {
        const row = await knex('bast')
            .where({ bast_id: explicitId, instansi_id: instansiId, contract_id: contractId })
            .first();
        if (!row) {
            throw errValidate(BAST_MSG.NOT_FOUND);
        }
        existing = row as Record<string, unknown>;
    } else {
        existing = await findResubmitTarget(knex, instansiId, contractId, jenis, lingkup, shape);
    }

    if (existing && isBastDocumentLocked(String(existing.bast_status ?? ''), existing.bast_terkunci)) {
        throw errValidate(BAST_MSG.LOCKED);
    }
    if (existing && createsNewBastDocument(String(existing.bast_status ?? ''), existing.bast_terkunci)) {
        throw errValidate(BAST_MSG.STATUS_ILLEGAL);
    }
    if (existing) {
        assertBastTransition(String(existing.bast_status ?? 'draft'), 'submitted');
    }

    try {
        let bastId: string;
        if (existing) {
            bastId = String(existing.bast_id);
            const patch: Record<string, unknown> = {
                bast_dokumen_url: dokumenUrl,
                bast_dikirim_pada: now,
                bast_status: 'submitted',
                bast_pemeriksa_user_id: pemeriksa,
                approved_by: null,
                updated_by: ctx.userId,
                updated_at: now,
            };
            if (shape.jenis) {
                patch.bast_jenis = jenis;
            }
            if (shape.lingkup) {
                patch.bast_lingkup = lingkup;
            }
            if (shape.nomor && params.bast_nomor !== undefined) {
                patch.bast_nomor = nomor;
            }
            if (shape.handover && params.handover_request_id !== undefined) {
                patch.handover_request_id = handoverId;
            }
            await knex('bast').where({ bast_id: bastId }).update(patch);
        } else {
            bastId = randomUUID();
            const insertRow: Record<string, unknown> = {
                bast_id: bastId,
                instansi_id: instansiId,
                contract_id: contractId,
                bast_dokumen_url: dokumenUrl,
                bast_dikirim_pada: now,
                bast_status: 'submitted',
                bast_pemeriksa_user_id: pemeriksa,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            };
            if (shape.jenis) {
                insertRow.bast_jenis = jenis;
            }
            if (shape.lingkup) {
                insertRow.bast_lingkup = lingkup;
            }
            if (shape.nomor) {
                insertRow.bast_nomor = nomor;
            }
            if (shape.handover) {
                insertRow.handover_request_id = handoverId;
            }
            if (shape.versi) {
                insertRow.bast_versi = await nextBastVersi(knex, instansiId, contractId, jenis, lingkup, shape);
            }
            if (shape.terkunci) {
                insertRow.bast_terkunci = false;
            }
            await knex('bast').insert(insertRow);
        }

        let approvalInstanceId: string | null = null;
        try {
            const started = await startApproval(knex, ctx as unknown as EprocCtx, {
                tipeDokumen: 'bast',
                dokumenId: bastId,
                snapshot: {
                    contract_id: contractId,
                    bast_jenis: jenis,
                    bast_dokumen_url: dokumenUrl,
                },
            });
            approvalInstanceId = started.approval_instance_id;
        } catch {
            /* matrix belum ada — BAST tetap diajukan */
        }

        await audit(knex, ctx, configTenantId, bastId, 'submit', existing ?? null, {
            bast_status: 'submitted',
            bast_jenis: jenis,
            bast_lingkup: lingkup,
            bast_nomor: nomor,
            bast_dokumen_url: dokumenUrl,
            approval_instance_id: approvalInstanceId,
        });

        if (pemeriksa && pemeriksa !== ctx.userId) {
            await notifySafe(knex, {
                user_id: pemeriksa,
                judul: 'BAST menunggu pemeriksaan',
                pesan: 'Ada BAST yang diajukan dan menunggu keputusan Anda.',
                entity_id: bastId,
            });
        }
        await notifyPics(
            knex,
            instansiId,
            String(contract.paket_id ?? ''),
            ctx.userId,
            'BAST diajukan',
            'BAST telah diajukan untuk pemeriksaan.',
            bastId,
        );

        return {
            result: {
                ok: true,
                bast_id: bastId,
                contract_id: contractId,
                bast_status: 'submitted',
                bast_jenis: jenis,
                approval_instance_id: approvalInstanceId,
            },
            message: 'BAST diajukan.',
        };
    } catch (err) {
        if ((err as { message?: string })?.message?.startsWith('ERR_VALIDATE')) {
            throw err;
        }
        reraiseDb(err);
    }
}

/** Setujui atau tolak BAST yang berstatus diajukan. */
export async function bastDecide(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'bast');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    if (await vendorScope(knex, ctx)) {
        throw errRbac('Penyedia tidak dapat memutuskan BAST.');
    }
    const decision = String(params.decision ?? '').trim().toLowerCase();
    if (decision !== 'approve' && decision !== 'reject') {
        throw errValidate(BAST_MSG.DECISION_INVALID);
    }
    const bastId = requireBastUuid(params.bast_id, BAST_MSG.NOT_FOUND);
    const note = String(params.note ?? params.catatan ?? '').trim();
    const shape = await bastShape(knex);

    const existing = await knex('bast')
        .where({ bast_id: bastId, instansi_id: instansiId })
        .first();
    if (!existing) {
        throw errValidate(BAST_MSG.NOT_FOUND);
    }
    const row = existing as {
        bast_id: string;
        contract_id: string;
        bast_status: string;
        bast_jenis?: string | null;
        created_by?: string | null;
    };
    if (!canDecideBast(row.bast_status)) {
        throw errValidate(BAST_MSG.STATUS_ILLEGAL);
    }

    const contract = await fetchContract(knex, instansiId, row.contract_id, null);
    const jenis = shape.jenis ? resolveBastJenis(row.bast_jenis) : 'closure';
    const nextStatus = decision === 'approve' ? 'approved' : 'rejected';
    const now = new Date();

    const patch: Record<string, unknown> = {
        bast_status: nextStatus,
        updated_by: ctx.userId,
        updated_at: now,
    };
    if (decision === 'approve') {
        patch.approved_by = ctx.userId;
        if (shape.terkunci) {
            patch.bast_terkunci = true;
        }
    }
    if (decision === 'approve') {
        assertBastTransition(row.bast_status, 'approved');
    } else {
        assertBastTransition(row.bast_status, 'rejected');
    }
    await knex('bast').where({ bast_id: bastId }).update(patch);

    if (decision === 'approve' && shouldCompleteContractOnApprove(jenis)) {
        const current = String(contract.contract_status ?? '');
        if (current !== 'completed' && current !== 'closed' && current !== 'cancelled') {
            await knex('contract').where({ contract_id: row.contract_id }).update({
                contract_status: 'completed',
                updated_by: ctx.userId,
                updated_at: now,
            });
        }
    }

    await audit(knex, ctx, configTenantId, bastId, decision, existing, {
        bast_status: nextStatus,
        bast_jenis: jenis,
        note: note || null,
    });

    const judul = decision === 'approve' ? 'BAST disetujui' : 'BAST ditolak';
    const pesan =
        decision === 'approve'
            ? 'BAST Anda telah disetujui.'
            : 'BAST Anda ditolak. Perbaiki dokumen lalu ajukan kembali.';
    if (row.created_by && row.created_by !== ctx.userId) {
        await notifySafe(knex, {
            user_id: row.created_by,
            judul,
            pesan,
            entity_id: bastId,
        });
    }
    await notifyPics(
        knex,
        instansiId,
        String(contract.paket_id ?? ''),
        ctx.userId,
        judul,
        pesan,
        bastId,
    );

    return {
        result: {
            ok: true,
            bast_id: bastId,
            contract_id: row.contract_id,
            bast_status: nextStatus,
            bast_jenis: jenis,
        },
        message: decision === 'approve' ? 'BAST disetujui.' : 'BAST ditolak.',
    };
}

/** Ajukan permohonan serah terima, lengkap dengan baris lingkup bila diisi. */
export async function handoverSubmit(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'handover_request');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await vendorScope(knex, ctx);
    const contractId = requireBastUuid(params.contract_id);
    const contract = await fetchContract(knex, instansiId, contractId, vendorId);
    const tipe = resolveHandoverTipe(params.handover_request_tipe ?? params.tipe);
    const jadwal = parseWhen(params.handover_request_jadwal ?? params.jadwal);
    const status: HandoverStatus = jadwal ? 'scheduled' : 'submitted';
    if (jadwal) {
        assertHandoverTransition('submitted', 'scheduled');
    }
    const items = parseHandoverItems(params.items ?? params.handover_items);
    const handoverId = randomUUID();
    const now = new Date();

    try {
        await knex.transaction(async (trx) => {
            await trx('handover_request').insert({
                handover_request_id: handoverId,
                instansi_id: instansiId,
                contract_id: contractId,
                handover_request_tipe: tipe,
                handover_request_diajukan_pada: now,
                requested_by: ctx.userId,
                handover_request_jadwal: jadwal,
                handover_request_status: status,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
            if (items.length > 0 && (await knex.schema.hasTable('handover_item'))) {
                await trx('handover_item').insert(
                    items.map((item) => ({
                        handover_item_id: randomUUID(),
                        instansi_id: instansiId,
                        contract_id: contractId,
                        handover_request_id: handoverId,
                        contract_item_id: item.contract_item_id,
                        contract_milestone_id: item.contract_milestone_id,
                        handover_item_qty_minta: item.qty_minta,
                        created_by: ctx.userId,
                        updated_by: ctx.userId,
                        created_at: now,
                        updated_at: now,
                    })),
                );
            }
        });
    } catch (err) {
        if (String((err as { message?: string })?.message ?? '').startsWith('ERR_')) {
            throw err;
        }
        reraiseDb(err);
    }

    await audit(knex, ctx, configTenantId, handoverId, 'submit', null, {
        handover_request_status: status,
        handover_request_tipe: tipe,
    }, 'handover_request');
    await notifyPics(
        knex,
        instansiId,
        String(contract.paket_id ?? ''),
        ctx.userId,
        'Permohonan serah terima diajukan',
        'Ada permohonan serah terima yang menunggu pemeriksaan.',
        handoverId,
        'handover_request',
    );

    return {
        result: {
            ok: true,
            handover_request_id: handoverId,
            contract_id: contractId,
            handover_request_status: status,
            handover_request_tipe: tipe,
        },
        message: 'Permohonan serah terima diajukan.',
    };
}

/** Jadwalkan, mulai, atau catat hasil pemeriksaan serah terima. */
export async function handoverInspect(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'handover_request');
    await assertTable(knex, 'handover_inspection');
    if (await vendorScope(knex, ctx)) {
        throw errRbac('Penyedia tidak dapat memeriksa serah terima.');
    }
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const handoverId = requireBastUuid(params.handover_request_id, BAST_MSG.HANDOVER_NOT_FOUND);
    const handover = await requireHandover(knex, instansiId, handoverId);
    const current = String(handover.handover_request_status ?? '');
    const step = resolveHandoverStep({
        step: params.step ?? params.langkah,
        hasil: params.handover_inspection_hasil ?? params.hasil,
        mulai: params.mulai ?? params.start,
        jadwal: params.handover_request_jadwal ?? params.jadwal,
    });
    const now = new Date();

    if (step === 'schedule') {
        const jadwal = parseWhen(params.handover_request_jadwal ?? params.jadwal);
        if (!jadwal) {
            throw errValidate(BAST_MSG.HANDOVER_JADWAL);
        }
        assertHandoverTransition(current, 'scheduled');
        await knex('handover_request').where({ handover_request_id: handoverId }).update({
            handover_request_status: 'scheduled',
            handover_request_jadwal: jadwal,
            updated_by: ctx.userId,
            updated_at: now,
        });
        await audit(knex, ctx, configTenantId, handoverId, 'schedule', handover, {
            handover_request_status: 'scheduled',
        }, 'handover_request');
        return {
            result: {
                ok: true,
                handover_request_id: handoverId,
                handover_request_status: 'scheduled',
            },
            message: 'Pemeriksaan dijadwalkan.',
        };
    }

    if (step === 'start') {
        assertHandoverTransition(current, 'inspecting');
        const inspectionId = await ensureOpenInspection(knex, ctx, instansiId, handover, now);
        await knex('handover_request').where({ handover_request_id: handoverId }).update({
            handover_request_status: 'inspecting',
            updated_by: ctx.userId,
            updated_at: now,
        });
        await audit(knex, ctx, configTenantId, handoverId, 'start', handover, {
            handover_request_status: 'inspecting',
            handover_inspection_id: inspectionId,
        }, 'handover_request');
        return {
            result: {
                ok: true,
                handover_request_id: handoverId,
                handover_request_status: 'inspecting',
                handover_inspection_id: inspectionId,
            },
            message: 'Pemeriksaan dimulai.',
        };
    }

    const hasil = resolveInspectionHasil(params.handover_inspection_hasil ?? params.hasil);
    const next = handoverStatusForHasil(hasil);
    assertHandoverTransition(current, next);
    if (next === 'accepted') {
        const findings = await findingsForHandover(knex, instansiId, handoverId);
        if (!canAcceptHandover(findings)) {
            throw errValidate(BAST_MSG.FINDING_BLOCKER);
        }
    }
    const catatanRaw = String(params.handover_inspection_catatan ?? params.catatan ?? '').trim();
    const inspector = String(params.inspector_user_id ?? '').trim() || ctx.userId;
    let inspectionId = '';
    try {
        inspectionId = await knex.transaction(async (trx) => {
            const open = await openInspection(trx, instansiId, handoverId);
            let id: string;
            if (open) {
                id = String(open.handover_inspection_id);
                await trx('handover_inspection').where({ handover_inspection_id: id }).update({
                    handover_inspection_hasil: hasil,
                    handover_inspection_catatan: catatanRaw || null,
                    handover_inspection_pada: now,
                    inspector_user_id: inspector,
                    updated_by: ctx.userId,
                    updated_at: now,
                });
            } else {
                id = randomUUID();
                await trx('handover_inspection').insert({
                    handover_inspection_id: id,
                    instansi_id: instansiId,
                    contract_id: handover.contract_id,
                    handover_request_id: handoverId,
                    inspector_user_id: inspector,
                    handover_inspection_pada: now,
                    handover_inspection_hasil: hasil,
                    handover_inspection_catatan: catatanRaw || null,
                    created_by: ctx.userId,
                    updated_by: ctx.userId,
                    created_at: now,
                    updated_at: now,
                });
            }
            await applyAcceptedQty(trx, instansiId, handoverId, params.qty_terima ?? params.accepted_items, ctx.userId);
            await trx('handover_request').where({ handover_request_id: handoverId }).update({
                handover_request_status: next,
                updated_by: ctx.userId,
                updated_at: now,
            });
            return id;
        });
    } catch (err) {
        if (String((err as { message?: string })?.message ?? '').startsWith('ERR_')) {
            throw err;
        }
        reraiseDb(err);
    }

    await audit(knex, ctx, configTenantId, handoverId, 'outcome', handover, {
        handover_request_status: next,
        handover_inspection_hasil: hasil,
        handover_inspection_id: inspectionId,
    }, 'handover_request');
    const requester = String(handover.requested_by ?? '');
    if (requester && requester !== ctx.userId) {
        await notifySafe(knex, {
            user_id: requester,
            judul: next === 'accepted' ? 'Serah terima diterima' : 'Hasil pemeriksaan serah terima',
            pesan: 'Hasil pemeriksaan serah terima sudah dicatat.',
            entity_id: handoverId,
            entity_type: 'handover_request',
        });
    }

    return {
        result: {
            ok: true,
            handover_request_id: handoverId,
            handover_request_status: next,
            handover_inspection_id: inspectionId,
            handover_inspection_hasil: hasil,
        },
        message: 'Hasil pemeriksaan dicatat.',
    };
}

/** Catat atau perbarui temuan pemeriksaan (punch list). */
export async function findingUpsert(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'inspection_finding');
    if (await vendorScope(knex, ctx)) {
        throw errRbac('Penyedia tidak dapat mencatat temuan pemeriksaan.');
    }
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const now = new Date();
    const findingId = parseBastUuid(params.inspection_finding_id, BAST_MSG.FINDING_NOT_FOUND);

    if (findingId) {
        const existing = await knex('inspection_finding')
            .where({ inspection_finding_id: findingId, instansi_id: instansiId })
            .first();
        if (!existing) {
            throw errValidate(BAST_MSG.FINDING_NOT_FOUND);
        }
        const row = existing as Record<string, unknown>;
        const inspection = await requireInspection(knex, instansiId, String(row.handover_inspection_id ?? ''));
        const handover = await requireHandover(knex, instansiId, String(inspection.handover_request_id ?? ''));
        assertFindingEditable(handover);
        const patch: Record<string, unknown> = {
            updated_by: ctx.userId,
            updated_at: now,
        };
        if (params.inspection_finding_uraian !== undefined || params.uraian !== undefined) {
            patch.inspection_finding_uraian = requireBastText(params.inspection_finding_uraian ?? params.uraian);
        }
        if (params.inspection_finding_tingkat !== undefined || params.tingkat !== undefined) {
            patch.inspection_finding_tingkat = resolveFindingTingkat(params.inspection_finding_tingkat ?? params.tingkat);
        }
        if (params.inspection_finding_status !== undefined || params.status !== undefined) {
            patch.inspection_finding_status = resolveFindingStatus(params.inspection_finding_status ?? params.status);
        }
        if (params.inspection_finding_jatuh_tempo !== undefined || params.jatuh_tempo !== undefined) {
            patch.inspection_finding_jatuh_tempo = parseFindingDue(params.inspection_finding_jatuh_tempo ?? params.jatuh_tempo);
        }
        await knex('inspection_finding').where({ inspection_finding_id: findingId }).update(patch);
        await audit(knex, ctx, configTenantId, findingId, 'update', existing, patch, 'inspection_finding');
        return {
            result: {
                ok: true,
                inspection_finding_id: findingId,
                handover_inspection_id: inspection.handover_inspection_id,
            },
            message: 'Temuan diperbarui.',
        };
    }

    const inspectionId = requireBastUuid(params.handover_inspection_id, BAST_MSG.INSPECTION_NOT_FOUND);
    const inspection = await requireInspection(knex, instansiId, inspectionId);
    const handover = await requireHandover(knex, instansiId, String(inspection.handover_request_id ?? ''));
    assertFindingEditable(handover);
    const uraian = requireBastText(params.inspection_finding_uraian ?? params.uraian);
    const tingkat = resolveFindingTingkat(params.inspection_finding_tingkat ?? params.tingkat);
    const status = resolveFindingStatus(params.inspection_finding_status ?? params.status);
    const due = parseFindingDue(params.inspection_finding_jatuh_tempo ?? params.jatuh_tempo);
    const id = randomUUID();
    try {
        await knex('inspection_finding').insert({
            inspection_finding_id: id,
            instansi_id: instansiId,
            contract_id: inspection.contract_id,
            handover_inspection_id: inspectionId,
            inspection_finding_uraian: uraian,
            inspection_finding_tingkat: tingkat,
            inspection_finding_jatuh_tempo: due,
            inspection_finding_status: status,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        if (String((err as { message?: string })?.message ?? '').startsWith('ERR_')) {
            throw err;
        }
        reraiseDb(err);
    }
    await audit(knex, ctx, configTenantId, id, 'insert', null, {
        inspection_finding_status: status,
        inspection_finding_tingkat: tingkat,
    }, 'inspection_finding');
    return {
        result: {
            ok: true,
            inspection_finding_id: id,
            handover_inspection_id: inspectionId,
            inspection_finding_status: status,
        },
        message: 'Temuan dicatat.',
    };
}

/** Daftar permohonan serah terima, atau satu berkas bila detail diminta. */
export async function handoverList(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'handover_request');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await vendorScope(knex, ctx);
    const handoverId = parseBastUuid(params.handover_request_id, BAST_MSG.HANDOVER_NOT_FOUND);
    if (flagOn(params.detail)) {
        if (!handoverId) {
            throw errValidate(BAST_MSG.HANDOVER_NOT_FOUND);
        }
        const bundle = await readHandoverBundle(knex, instansiId, handoverId);
        if (!bundle) {
            throw errValidate(BAST_MSG.HANDOVER_NOT_FOUND);
        }
        if (vendorId && !canVendorAccessContract(vendorId, String(bundle.vendor_id ?? ''))) {
            throw errValidate(BAST_MSG.HANDOVER_NOT_FOUND);
        }
        return bundle;
    }

    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = resolveHandoverStatusFilter(params.handover_request_status ?? params.status);
    const tipe = resolveHandoverTipeFilter(params.handover_request_tipe ?? params.tipe);
    const contractId = parseBastUuid(params.contract_id, BAST_MSG.REQUIRED_FIELD);
    const sort = resolveHandoverSort(params.sort_field, params.sort_order);

    let q = knex('handover_request as h')
        .leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'h.contract_id').andOn('c.instansi_id', '=', 'h.instansi_id');
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id')
        .where('h.instansi_id', instansiId);
    if (vendorId) {
        q = q.where('c.vendor_id', vendorId);
    }
    if (contractId) {
        q = q.where('h.contract_id', contractId);
    }
    if (handoverId) {
        q = q.where('h.handover_request_id', handoverId);
    }
    if (status) {
        q = q.where('h.handover_request_status', status);
    }
    if (tipe) {
        q = q.where('h.handover_request_tipe', tipe);
    }
    q = applyKeywordIlike(q, keyword, ['c.contract_nomor', 'v.vendor_nama']);

    const countRow = await q.clone().countDistinct('h.handover_request_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);
    const rows = await q
        .clone()
        .orderBy(sort.column, sort.dir)
        .offset(offset)
        .limit(limit)
        .select(
            'h.handover_request_id',
            'h.contract_id',
            'h.handover_request_tipe',
            'h.handover_request_diajukan_pada',
            'h.requested_by',
            'h.handover_request_jadwal',
            'h.handover_request_status',
            'h.created_at',
            'c.contract_nomor',
            'c.vendor_id',
            'v.vendor_nama',
        );
    return listResponse(rows, total, page, limit);
}

/** Daftar temuan pemeriksaan. */
export async function findingList(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'inspection_finding');
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const vendorId = await vendorScope(knex, ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const status = resolveFindingStatusFilter(params.inspection_finding_status ?? params.status);
    const contractId = parseBastUuid(params.contract_id, BAST_MSG.REQUIRED_FIELD);
    const handoverId = parseBastUuid(params.handover_request_id, BAST_MSG.HANDOVER_NOT_FOUND);
    const inspectionId = parseBastUuid(params.handover_inspection_id, BAST_MSG.INSPECTION_NOT_FOUND);

    let q = knex('inspection_finding as f')
        .join('handover_inspection as i', 'i.handover_inspection_id', 'f.handover_inspection_id')
        .join('handover_request as h', 'h.handover_request_id', 'i.handover_request_id')
        .leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'f.contract_id').andOn('c.instansi_id', '=', 'f.instansi_id');
        })
        .where('f.instansi_id', instansiId);
    if (vendorId) {
        q = q.where('c.vendor_id', vendorId);
    }
    if (contractId) {
        q = q.where('f.contract_id', contractId);
    }
    if (handoverId) {
        q = q.where('h.handover_request_id', handoverId);
    }
    if (inspectionId) {
        q = q.where('f.handover_inspection_id', inspectionId);
    }
    if (status) {
        q = q.where('f.inspection_finding_status', status);
    }
    q = applyKeywordIlike(q, keyword, ['f.inspection_finding_uraian', 'c.contract_nomor']);

    const countRow = await q.clone().countDistinct('f.inspection_finding_id as c').first();
    const total = Number((countRow as { c?: unknown })?.c ?? 0);
    const rows = await q
        .clone()
        .orderBy('f.created_at', 'desc')
        .offset(offset)
        .limit(limit)
        .select(
            'f.inspection_finding_id',
            'f.contract_id',
            'f.handover_inspection_id',
            'f.inspection_finding_uraian',
            'f.inspection_finding_tingkat',
            'f.inspection_finding_jatuh_tempo',
            'f.inspection_finding_status',
            'f.created_at',
            'i.handover_request_id',
            'i.handover_inspection_hasil',
            'h.handover_request_status',
            'h.handover_request_tipe',
            'c.contract_nomor',
        );
    return listResponse(rows, total, page, limit);
}

/** Waktu opsional; nilai yang tidak bisa dibaca ditolak. */
function parseWhen(raw: unknown): Date | null {
    if (raw == null || String(raw).trim() === '') {
        return null;
    }
    const date = raw instanceof Date ? raw : new Date(String(raw));
    if (Number.isNaN(date.getTime())) {
        throw errValidate(BAST_MSG.JADWAL_INVALID);
    }
    return date;
}

/** Bendera query yang dianggap aktif. */
function flagOn(raw: unknown): boolean {
    return raw === true || raw === 1 || raw === '1' || raw === 'true';
}

/** Baris lingkup pada pengajuan serah terima. Baris kosong diabaikan. */
function parseHandoverItems(raw: unknown): HandoverItemInput[] {
    if (raw == null || raw === '') {
        return [];
    }
    if (!Array.isArray(raw)) {
        throw errValidate(BAST_MSG.CHECK_FAILED);
    }
    const items: HandoverItemInput[] = [];
    for (const item of raw) {
        if (!item || typeof item !== 'object') {
            throw errValidate(BAST_MSG.CHECK_FAILED);
        }
        const row = item as Record<string, unknown>;
        const contractItemId = parseBastUuid(row.contract_item_id, BAST_MSG.REF_NOT_FOUND);
        const milestoneId = parseBastUuid(row.contract_milestone_id, BAST_MSG.REF_NOT_FOUND);
        const qty = parseNonNegativeQty(row.qty_minta ?? row.handover_item_qty_minta);
        if (!contractItemId && !milestoneId && qty == null) {
            continue;
        }
        items.push({
            contract_item_id: contractItemId,
            contract_milestone_id: milestoneId,
            qty_minta: qty,
        });
    }
    return items;
}

/** Filter status temuan; kosong = semua, nilai asing ditolak. */
function resolveFindingStatusFilter(raw: unknown): string | null {
    const text = String(raw ?? '').trim().toLowerCase();
    if (text === '' || text === 'semua') {
        return null;
    }
    return resolveFindingStatus(text);
}

/** Serah terima milik tenant. */
async function requireHandover(
    knex: Knex,
    instansiId: string,
    handoverId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('handover_request')
        .where({ handover_request_id: handoverId, instansi_id: instansiId })
        .first();
    if (!row) {
        throw errValidate(BAST_MSG.HANDOVER_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Pemeriksaan milik tenant. */
async function requireInspection(
    knex: Knex,
    instansiId: string,
    inspectionId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('handover_inspection')
        .where({ handover_inspection_id: inspectionId, instansi_id: instansiId })
        .first();
    if (!row) {
        throw errValidate(BAST_MSG.INSPECTION_NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Inspeksi yang belum punya hasil, untuk dilanjutkan. */
async function openInspection(
    knex: Knex,
    instansiId: string,
    handoverId: string,
): Promise<Record<string, unknown> | undefined> {
    const row = await knex('handover_inspection')
        .where({ handover_request_id: handoverId, instansi_id: instansiId })
        .whereNull('handover_inspection_hasil')
        .orderBy('created_at', 'desc')
        .first();
    return row as Record<string, unknown> | undefined;
}

/** Buat inspeksi terbuka bila belum ada. */
async function ensureOpenInspection(
    knex: Knex,
    ctx: BastActorCtx,
    instansiId: string,
    handover: Record<string, unknown>,
    now: Date,
): Promise<string> {
    const handoverId = String(handover.handover_request_id);
    const open = await openInspection(knex, instansiId, handoverId);
    if (open) {
        return String(open.handover_inspection_id);
    }
    const inspectionId = randomUUID();
    try {
        await knex('handover_inspection').insert({
            handover_inspection_id: inspectionId,
            instansi_id: instansiId,
            contract_id: handover.contract_id,
            handover_request_id: handoverId,
            inspector_user_id: ctx.userId,
            handover_inspection_pada: now,
            handover_inspection_hasil: null,
            handover_inspection_catatan: null,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        if (String((err as { message?: string })?.message ?? '').startsWith('ERR_')) {
            throw err;
        }
        reraiseDb(err);
    }
    return inspectionId;
}

/** Temuan pada seluruh inspeksi satu serah terima. */
async function findingsForHandover(
    knex: Knex,
    instansiId: string,
    handoverId: string,
): Promise<{ tingkat: string; status: string }[]> {
    if (!(await knex.schema.hasTable('inspection_finding'))) {
        return [];
    }
    const rows = await knex('inspection_finding as f')
        .join('handover_inspection as i', 'i.handover_inspection_id', 'f.handover_inspection_id')
        .where({ 'i.handover_request_id': handoverId, 'f.instansi_id': instansiId })
        .select('f.inspection_finding_tingkat as tingkat', 'f.inspection_finding_status as status');
    return rows as { tingkat: string; status: string }[];
}

/** Pelaksanaan (dan tautan yang diisi) harus sudah diterima dan bebas blocker. */
async function assertBastHandover(
    knex: Knex,
    instansiId: string,
    contractId: string,
    jenis: BastJenis,
    handoverId: string | null,
): Promise<void> {
    if (!(await knex.schema.hasTable('handover_request'))) {
        return;
    }
    if (bastNeedsAcceptedHandover(jenis) && !handoverId) {
        throw errValidate(BAST_MSG.HANDOVER_REQUIRED);
    }
    if (!handoverId) {
        return;
    }
    const handover = await knex('handover_request')
        .where({
            handover_request_id: handoverId,
            instansi_id: instansiId,
            contract_id: contractId,
        })
        .first();
    if (!handover) {
        throw errValidate(BAST_MSG.HANDOVER_NOT_FOUND);
    }
    if (String((handover as { handover_request_status?: string }).handover_request_status ?? '') !== 'accepted') {
        throw errValidate(BAST_MSG.HANDOVER_NOT_ACCEPTED);
    }
    const findings = await findingsForHandover(knex, instansiId, handoverId);
    if (!canAcceptHandover(findings)) {
        throw errValidate(BAST_MSG.FINDING_BLOCKER);
    }
}

/** Versi berikutnya untuk kontrak + jenis + lingkup yang sama. */
async function nextBastVersi(
    knex: Knex,
    instansiId: string,
    contractId: string,
    jenis: BastJenis,
    lingkup: BastLingkup | null,
    shape: BastShape,
): Promise<number> {
    let q = knex('bast').where({ instansi_id: instansiId, contract_id: contractId });
    if (shape.jenis) {
        q = q.where({ bast_jenis: jenis });
    }
    if (shape.lingkup) {
        q = lingkup ? q.where({ bast_lingkup: lingkup }) : q.whereNull('bast_lingkup');
    }
    const row = await q.max({ v: 'bast_versi' }).first();
    return Number((row as { v?: unknown } | undefined)?.v ?? 0) + 1;
}

/** Kuantitas diterima pada baris lingkup serah terima ini. */
async function applyAcceptedQty(
    knex: Knex,
    instansiId: string,
    handoverId: string,
    raw: unknown,
    userId: string,
): Promise<void> {
    if (raw == null || raw === '') {
        return;
    }
    if (!Array.isArray(raw)) {
        throw errValidate(BAST_MSG.CHECK_FAILED);
    }
    if (!(await knex.schema.hasTable('handover_item'))) {
        return;
    }
    const now = new Date();
    for (const item of raw) {
        if (!item || typeof item !== 'object') {
            throw errValidate(BAST_MSG.CHECK_FAILED);
        }
        const row = item as Record<string, unknown>;
        const itemId = requireBastUuid(row.handover_item_id, BAST_MSG.REF_NOT_FOUND);
        const qty = parseNonNegativeQty(row.qty_terima ?? row.handover_item_qty_terima);
        const updated = await knex('handover_item')
            .where({
                handover_item_id: itemId,
                handover_request_id: handoverId,
                instansi_id: instansiId,
            })
            .update({
                handover_item_qty_terima: qty,
                updated_by: userId,
                updated_at: now,
            });
        if (!updated) {
            throw errValidate(BAST_MSG.REF_NOT_FOUND);
        }
    }
}

/** Temuan hanya diubah selama pemeriksaan atau perbaikan. */
function assertFindingEditable(handover: Record<string, unknown>): void {
    const status = String(handover.handover_request_status ?? '');
    if (status === 'accepted' || status === 'rejected') {
        throw errValidate(BAST_MSG.FINDING_LOCKED);
    }
    if (status !== 'scheduled' && status !== 'inspecting' && status !== 'rectification_required') {
        throw errValidate(BAST_MSG.HANDOVER_STATUS);
    }
}

/** Serah terima beserta item, inspeksi, dan temuan. */
async function readHandoverBundle(
    knex: Knex,
    instansiId: string,
    handoverId: string,
): Promise<Record<string, unknown> | null> {
    const row = await knex('handover_request as h')
        .leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'h.contract_id').andOn('c.instansi_id', '=', 'h.instansi_id');
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id')
        .where({ 'h.handover_request_id': handoverId, 'h.instansi_id': instansiId })
        .select(
            'h.handover_request_id',
            'h.instansi_id',
            'h.contract_id',
            'h.handover_request_tipe',
            'h.handover_request_diajukan_pada',
            'h.requested_by',
            'h.handover_request_jadwal',
            'h.handover_request_status',
            'h.created_at',
            'h.updated_at',
            'c.contract_nomor',
            'c.vendor_id',
            'c.paket_id',
            'v.vendor_nama',
        )
        .first();
    if (!row) {
        return null;
    }
    const bundle = row as Record<string, unknown>;
    bundle.items = (await knex.schema.hasTable('handover_item'))
        ? await knex('handover_item')
            .where({ handover_request_id: handoverId, instansi_id: instansiId })
            .orderBy('created_at', 'asc')
        : [];
    const inspections = (await knex.schema.hasTable('handover_inspection'))
        ? ((await knex('handover_inspection')
            .where({ handover_request_id: handoverId, instansi_id: instansiId })
            .orderBy('created_at', 'desc')) as Record<string, unknown>[])
        : [];
    bundle.inspections = inspections;
    const inspectionIds = inspections.map((item) => String(item.handover_inspection_id));
    bundle.findings = inspectionIds.length > 0 && (await knex.schema.hasTable('inspection_finding'))
        ? await knex('inspection_finding')
            .where({ instansi_id: instansiId })
            .whereIn('handover_inspection_id', inspectionIds)
            .orderBy('created_at', 'desc')
        : [];
    return bundle;
}

/**
 * Hook serah BAST ke modul inventory/gudang (stub fase 2.4).
 * Integrasi nyata menyusul; saat flag tenant off atau belum diimplementasi → no-op aman.
 */
export async function bastHandoffInventory(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
): Promise<{ ok: true; skipped: true; stub?: true }> {
    const configTenantId = await instansiOf(knex, ctx, params);
    const instansiId = await instansiOf(knex, ctx, params);
    const flags = await loadFlags(knex, configTenantId);
    requireBastUuid(params.bast_id, BAST_MSG.NOT_FOUND);
    if (!flags.inventory_enabled) {
        return { ok: true, skipped: true };
    }
    return { ok: true, skipped: true, stub: true };
}
