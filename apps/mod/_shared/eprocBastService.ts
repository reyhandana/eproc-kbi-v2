import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from './eprocAudit.js';
import { startApproval } from './eprocApproval.js';
import { canVendorAccessContract } from './eprocContractHelpers.js';
import { eprocNotify } from './eprocNotify.js';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';
import { resolveVendorId, userHasGroup } from './eprocVendorHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errRbac, errValidate } from './fwUserFacingErrors.js';
import {
    BAST_MSG,
    canDecideBast,
    canSubmitBast,
    isBastCheckViolation,
    isBastUniqueViolation,
    parseBastUuid,
    requireBastText,
    requireBastUuid,
    resolveBastJenis,
    resolveBastJenisFilter,
    resolveBastLingkup,
    resolveBastSort,
    resolveBastStatusFilter,
    shouldCompleteContractOnApprove,
    type BastJenis,
    type BastLingkup,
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
};

/** tenant_id sesi. */
function tenantOf(ctx: BastActorCtx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(BAST_MSG.TENANT);
    }
}

/** Pastikan tabel ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await knex.schema.hasTable(table))) {
        throw errValidate(BAST_MSG.NOT_AVAILABLE);
    }
}

/** Kolom perluasan yang sudah ada di tabel bast. */
async function bastShape(knex: Knex): Promise<BastShape> {
    const [jenis, lingkup, nomor, handover] = await Promise.all([
        knex.schema.hasColumn('bast', 'bast_jenis'),
        knex.schema.hasColumn('bast', 'bast_lingkup'),
        knex.schema.hasColumn('bast', 'bast_nomor'),
        knex.schema.hasColumn('bast', 'handover_request_id'),
    ]);
    return { jenis, lingkup, nomor, handover };
}

/** Ubah pelanggaran unik/CHECK menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isBastUniqueViolation(err)) {
        throw errValidate(BAST_MSG.UNIQUE_CONFLICT);
    }
    if (isBastCheckViolation(err)) {
        throw errValidate(BAST_MSG.CHECK_FAILED);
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
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity: 'bast',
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
    },
): Promise<void> {
    try {
        await eprocNotify(knex, {
            user_id: params.user_id,
            jenis: 'info',
            judul: params.judul,
            pesan: params.pesan ?? null,
            module_id: 'contract-bast',
            entity_type: 'bast',
            entity_id: params.entity_id ?? null,
        });
    } catch {
        /* notifikasi bukan jalur kritis */
    }
}

/** Beri tahu PIC aktif paket. */
async function notifyPics(
    knex: Knex,
    tenantId: string,
    paketId: string,
    exceptUserId: string,
    judul: string,
    pesan: string,
    entityId: string,
): Promise<void> {
    if (!paketId || !(await knex.schema.hasTable('pic'))) {
        return;
    }
    const pics = await knex('pic')
        .where({ paket_id: paketId, tenant_id: tenantId, pic_status: 'aktif' })
        .select('user_id');
    for (const pic of pics as { user_id: string }[]) {
        if (pic.user_id && pic.user_id !== exceptUserId) {
            await notifySafe(knex, {
                user_id: pic.user_id,
                judul,
                pesan,
                entity_id: entityId,
            });
        }
    }
}

/** Grup yang boleh melihat seluruh BAST tenant, bukan hanya kontrak sendiri. */
const BAST_STAFF_GROUPS = [
    'developer',
    'admin-master-data',
    'tim-pengadaan',
    'pemeriksa-bast',
    'pengawas-teknis',
    'contract-owner',
    'executive',
] as const;

/**
 * Vendor murni dibatasi kontraknya sendiri.
 * Null = staf (termasuk akun yang juga anggota grup vendor).
 */
async function vendorScope(knex: Knex, ctx: BastActorCtx): Promise<string | null> {
    if (!(await userHasGroup(knex, ctx.userId, 'vendor'))) {
        return null;
    }
    for (const groupId of BAST_STAFF_GROUPS) {
        if (await userHasGroup(knex, ctx.userId, groupId)) {
            return null;
        }
    }
    const vendorId = await resolveVendorId(knex, ctx.userId);
    if (!vendorId) {
        throw errValidate(BAST_MSG.VENDOR_UNLINKED);
    }
    return vendorId;
}

/** Ambil kontrak tenant; penyedia hanya kontrak miliknya. */
async function fetchContract(
    knex: Knex,
    tenantId: string,
    contractId: string,
    vendorId: string | null,
): Promise<Record<string, unknown>> {
    await assertTable(knex, 'contract');
    const row = await knex('contract')
        .where({ contract_id: contractId, tenant_id: tenantId })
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
    const tenantId = tenantOf(ctx);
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
            this.on('c.contract_id', '=', 'b.contract_id').andOn('c.tenant_id', '=', 'b.tenant_id');
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id')
        .leftJoin('paket as p', 'p.paket_id', 'c.paket_id')
        .where('b.tenant_id', tenantId);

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
    const tenantId = tenantOf(ctx);
    const vendorId = await vendorScope(knex, ctx);
    const bastId = requireBastUuid(params.bast_id, BAST_MSG.NOT_FOUND);
    const shape = await bastShape(knex);

    const row = await knex('bast as b')
        .leftJoin('contract as c', function joinContract() {
            this.on('c.contract_id', '=', 'b.contract_id').andOn('c.tenant_id', '=', 'b.tenant_id');
        })
        .leftJoin('vendor as v', 'v.vendor_id', 'c.vendor_id')
        .leftJoin('paket as p', 'p.paket_id', 'c.paket_id')
        .where({ 'b.bast_id': bastId, 'b.tenant_id': tenantId })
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
    return detail;
}

/** Cari baris terbuka (draf/ditolak) untuk kontrak + jenis + lingkup yang sama. */
async function findResubmitTarget(
    knex: Knex,
    tenantId: string,
    contractId: string,
    jenis: BastJenis,
    lingkup: BastLingkup | null,
    shape: BastShape,
): Promise<Record<string, unknown> | undefined> {
    let q = knex('bast').where({ tenant_id: tenantId, contract_id: contractId });
    if (shape.jenis) {
        q = q.where({ bast_jenis: jenis });
    }
    if (shape.lingkup) {
        q = lingkup ? q.where({ bast_lingkup: lingkup }) : q.whereNull('bast_lingkup');
    }
    const row = await q.orderBy('created_at', 'desc').first();
    return row as Record<string, unknown> | undefined;
}

/** Ajukan BAST (baru atau ulang dari draf/ditolak). */
export async function bastSubmit(
    knex: Knex,
    ctx: BastActorCtx,
    params: Record<string, unknown>,
) {
    await assertTable(knex, 'bast');
    const tenantId = tenantOf(ctx);
    const vendorId = await vendorScope(knex, ctx);
    const contractId = requireBastUuid(params.contract_id);
    const contract = await fetchContract(knex, tenantId, contractId, vendorId);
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

    if (handoverId && (await knex.schema.hasTable('handover_request'))) {
        const handover = await knex('handover_request')
            .where({
                handover_request_id: handoverId,
                tenant_id: tenantId,
                contract_id: contractId,
            })
            .first();
        if (!handover) {
            throw errValidate(BAST_MSG.HANDOVER_NOT_FOUND);
        }
    }

    let existing: Record<string, unknown> | undefined;
    if (explicitId) {
        const row = await knex('bast')
            .where({ bast_id: explicitId, tenant_id: tenantId, contract_id: contractId })
            .first();
        if (!row) {
            throw errValidate(BAST_MSG.NOT_FOUND);
        }
        existing = row as Record<string, unknown>;
    } else {
        existing = await findResubmitTarget(knex, tenantId, contractId, jenis, lingkup, shape);
    }

    if (existing && !canSubmitBast(String(existing.bast_status ?? ''))) {
        throw errValidate(BAST_MSG.STATUS_ILLEGAL);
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
                tenant_id: tenantId,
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

        await audit(knex, ctx, tenantId, bastId, 'submit', existing ?? null, {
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
            tenantId,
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
    const tenantId = tenantOf(ctx);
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
        .where({ bast_id: bastId, tenant_id: tenantId })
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

    const contract = await fetchContract(knex, tenantId, row.contract_id, null);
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

    await audit(knex, ctx, tenantId, bastId, decision, existing, {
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
        tenantId,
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

/** Stub pengajuan serah terima — dilengkapi pada fase pemeriksaan. */
export function handoverSubmit(): never {
    throw errValidate(BAST_MSG.HANDOVER_LATER);
}

/** Stub inspeksi serah terima. */
export function handoverInspect(): never {
    throw errValidate(BAST_MSG.HANDOVER_LATER);
}

/** Stub temuan pemeriksaan. */
export function findingUpsert(): never {
    throw errValidate(BAST_MSG.FINDING_LATER);
}
