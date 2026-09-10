import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { startApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { loadFlags } from './eprocFlags.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { getStrukturUserContext, listOrganisasiPicklist, STR_TABLE } from './eprocStruktur.js';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import {
    assertEditableStatus,
    assertJustifikasiIfPenunjukan,
    assertLingkupForSubmit,
    assertPrakondisiRefs,
    assertStandaloneRequestForm,
    clampLingkupListForJenisKontrak,
    computeItemSubtotal,
    computeSaldoAfterRelease,
    computeSaldoAfterReserve,
    USULAN_MSG,
    isPgCheckViolation,
    isPgUniqueViolation,
    loadPlanBinding,
    loadTimOtomatisAmbang,
    mapApprovalMatrixError,
    mapInstanceStatusToUsulan,
    parseOptionalDate,
    parseOptionalHps,
    parseOptionalUuid,
    requireHps,
    requireText,
    requireUuid,
    sumLingkupHps,
    USULAN_SUBMITTABLE_STATUS,
    validatePaguBinding,
    verifyPrakondisiSigned,
    type UsulanStatus,
} from './eprocUsulanHelpers.js';

/** Logika domain usulan — dipakai handler list / edit / view. */

/** Context dispatcher yang dipakai service usulan (list / edit / view). */
export type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate(USULAN_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(USULAN_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err) || isPgCheckViolation(err)) {
        throw errValidate(USULAN_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Tulis jejak audit bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    entity: string,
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
        entity,
        id,
        action,
        before: before ?? null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Ambil header usulan milik tenant atau 422. */
async function fetchUsulan(
    knex: Knex,
    tenantId: string,
    usulanId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('usulan').where({ usulan_id: usulanId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(USULAN_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** True bila kolom usulan_saldo_reserved tersedia. */
async function hasSaldoReservedCol(knex: Knex): Promise<boolean> {
    try {
        return await knex.schema.hasColumn('usulan', 'usulan_saldo_reserved');
    } catch {
        return false;
    }
}

/** Baca flag reserved dari baris (fallback false). */
function isSaldoReserved(row: Record<string, unknown>): boolean {
    const v = row.usulan_saldo_reserved;
    return v === true || v === 1 || v === 't' || v === 'true';
}

/** Reservasi pagu: kurangi saldo item + tandai usulan. */
async function reserveSaldo(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        usulanId: string;
        rencanaItemId: string;
        hps: number;
        userId: string;
        hasReservedCol: boolean;
    },
): Promise<void> {
    const item = await trx('rencana_item')
        .where({ rencana_item_id: opts.rencanaItemId, tenant_id: opts.tenantId })
        .forUpdate()
        .first();
    if (!item) {
        throw errValidate(USULAN_MSG.RENCANA_ITEM_NOT_FOUND);
    }
    const saldo = Number((item as { rencana_item_saldo?: unknown }).rencana_item_saldo);
    const next = computeSaldoAfterReserve(saldo, opts.hps);
    if (next < 0) {
        throw errValidate(USULAN_MSG.PAGU_EXCEEDED);
    }
    const now = trx.fn.now();
    await trx('rencana_item').where({ rencana_item_id: opts.rencanaItemId }).update({
        rencana_item_saldo: next,
        updated_by: opts.userId,
        updated_at: now,
    });
    if (opts.hasReservedCol) {
        await trx('usulan').where({ usulan_id: opts.usulanId }).update({
            usulan_saldo_reserved: true,
            updated_by: opts.userId,
            updated_at: now,
        });
    }
}

/** Lepas reservasi pagu bila sebelumnya direserve. */
async function releaseSaldoIfNeeded(
    trx: Knex,
    opts: {
        tenantId: string;
        row: Record<string, unknown>;
        userId: string;
        hasReservedCol: boolean;
    },
): Promise<void> {
    // Tanpa kolom flag: jangan release spekulatif (hindari inflate saldo di mode loose).
    if (!opts.hasReservedCol || !isSaldoReserved(opts.row)) {
        return;
    }
    const itemId = String(opts.row.rencana_item_id ?? '').trim();
    const hps = Number(opts.row.usulan_hps);
    if (itemId === '' || !Number.isFinite(hps) || hps < 0) {
        return;
    }
    if (!(await trx.schema.hasTable('rencana_item'))) {
        return;
    }
    const item = await trx('rencana_item')
        .where({ rencana_item_id: itemId, tenant_id: opts.tenantId })
        .forUpdate()
        .first();
    if (!item) {
        return;
    }
    const saldo = Number((item as { rencana_item_saldo?: unknown }).rencana_item_saldo);
    const next = computeSaldoAfterRelease(saldo, hps);
    const now = trx.fn.now();
    await trx('rencana_item').where({ rencana_item_id: itemId }).update({
        rencana_item_saldo: next,
        updated_by: opts.userId,
        updated_at: now,
    });
    if (opts.hasReservedCol) {
        await trx('usulan').where({ usulan_id: opts.row.usulan_id }).update({
            usulan_saldo_reserved: false,
            updated_by: opts.userId,
            updated_at: now,
        });
    }
}

/**
 * Selaraskan status usulan dengan instance approval terminal (tipe dokumen usulan).
 * Saat ditolak/dikembalikan: release saldo bila pernah direserve.
 * Saat disetujui: commit (saldo tetap terpotong; clear flag reserved tanpa menambah saldo).
 */
async function syncApprovalStatus(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    row: Record<string, unknown>,
): Promise<Record<string, unknown>> {
    const status = String(row.usulan_status ?? '');
    if (status !== 'pending' && status !== 'dikirim') {
        return row;
    }
    if (!(await knex.schema.hasTable('approval_instance'))) {
        return row;
    }

    const instance = await knex('approval_instance')
        .where({
            tenant_id: tenantId,
            approval_instance_tipe_dokumen: 'usulan',
            approval_instance_dokumen_id: String(row.usulan_id),
        })
        .orderBy('updated_at', 'desc')
        .first();

    if (!instance) {
        return row;
    }

    const mapped = mapInstanceStatusToUsulan(
        String((instance as { approval_instance_status?: string }).approval_instance_status ?? ''),
    );
    if (!mapped || mapped === row.usulan_status) {
        return row;
    }

    const reservedCol = await hasSaldoReservedCol(knex);

    await knex.transaction(async (trx) => {
        const now = trx.fn.now();
        if (mapped === 'ditolak' || mapped === 'dikembalikan') {
            await releaseSaldoIfNeeded(trx, {
                tenantId,
                row,
                userId: ctx.userId,
                hasReservedCol: reservedCol,
            });
        } else if (mapped === 'disetujui' && reservedCol) {
            // Commit reservasi: flag off tanpa menambah saldo kembali
            await trx('usulan').where({ usulan_id: row.usulan_id }).update({
                usulan_saldo_reserved: false,
            });
        }

        await trx('usulan').where({ usulan_id: row.usulan_id }).update({
            usulan_status: mapped,
            updated_by: ctx.userId,
            updated_at: now,
            approved_by: mapped === 'disetujui' ? ctx.userId : row.approved_by,
        });
    });

    return {
        ...row,
        usulan_status: mapped,
        usulan_saldo_reserved: mapped === 'disetujui' || mapped === 'ditolak' || mapped === 'dikembalikan'
            ? false
            : row.usulan_saldo_reserved,
        approved_by: mapped === 'disetujui' ? ctx.userId : row.approved_by,
    };
}

/** Kolom teks identitas di header usulan (selain tanggal / FK / pagu). */
const USULAN_HEADER_TEXT_COLS = [
    'usulan_nomor',
    'usulan_pic',
    'usulan_kategori',
    'usulan_lokasi',
    'usulan_sumber_anggaran',
    'usulan_kode_anggaran',
] as const;

/** Kolom teks di usulan_detail termasuk pelaksanaan & kontrak. */
const USULAN_DETAIL_TEXT_COLS = [
    'usulan_justifikasi',
    'usulan_penunjukan_ke',
    'usulan_potensi_kenaikan_harga',
    'usulan_target_pelaksanaan',
    'usulan_jangka_waktu',
    'usulan_jenis_kontrak',
    'usulan_cara_pembayaran',
    'usulan_tkdn',
    'usulan_pic_teknis',
] as const;

/** Isi kolom identitas header bila kolom ada di skema. */
async function applyHeaderIdentitas(
    knex: Knex,
    target: Record<string, unknown>,
    params: Record<string, unknown>,
    mode: 'insert' | 'update',
): Promise<void> {
    for (const col of USULAN_HEADER_TEXT_COLS) {
        if (mode === 'update' && params[col] === undefined) {
            continue;
        }
        if (await knex.schema.hasColumn('usulan', col)) {
            target[col] = parseOptionalText(params[col]);
        }
    }
    if (mode === 'insert' || params.usulan_tanggal !== undefined) {
        if (await knex.schema.hasColumn('usulan', 'usulan_tanggal')) {
            const ymd = parseOptionalDate(params.usulan_tanggal);
            target.usulan_tanggal = ymd;
        }
    }
    if (mode === 'insert' || params.jenis_pengadaan_id !== undefined) {
        if (await knex.schema.hasColumn('usulan', 'jenis_pengadaan_id')) {
            target.jenis_pengadaan_id = parseOptionalUuid(params.jenis_pengadaan_id);
        }
    }
    if (mode === 'insert' || params.usulan_pagu !== undefined) {
        if (await knex.schema.hasColumn('usulan', 'usulan_pagu')) {
            const pagu = parseOptionalNumeric(params.usulan_pagu);
            if (pagu != null && pagu < 0) {
                throw errValidate(USULAN_MSG.CHECK_FAILED);
            }
            target.usulan_pagu = pagu;
        }
    }
}

/** Isi organisasi_id + snapshot unit_id dari unit kerja (kolom lama unit_id tetap). */
async function applyOrganisasiAndUnit(
    knex: Knex,
    tenantId: string,
    target: Record<string, unknown>,
    params: Record<string, unknown>,
    mode: 'insert' | 'update',
    ctx: Ctx,
): Promise<void> {
    const hasOrgCol = await knex.schema.hasColumn('usulan', 'organisasi_id');
    let hasOrgTable = false;
    try {
        hasOrgTable = await knex.schema.hasTable(STR_TABLE.organisasi);
    } catch {
        hasOrgTable = false;
    }

    let orgId: string | null | undefined;
    if (mode === 'update' && params.organisasi_id === undefined) {
        orgId = undefined;
    } else {
        orgId = parseOptionalUuid(params.organisasi_id);
    }

    if (mode === 'insert' && !orgId && hasOrgTable) {
        try {
            const struktur = await getStrukturUserContext(knex, { user_id: ctx.userId, flag: 'primary' });
            orgId = struktur.organisasi_id;
        } catch {
            /* tabel struktur belum siap */
        }
    }

    if (orgId === undefined) {
        return;
    }

    if (orgId && hasOrgTable) {
        const org = await knex(STR_TABLE.organisasi)
            .where({ organisasi_id: orgId, tenant_id: tenantId })
            .first('organisasi_id', 'organisasi_kode');
        if (!org) {
            throw errValidate(USULAN_MSG.UNIT_NOT_FOUND);
        }
        if (hasOrgCol) {
            target.organisasi_id = org.organisasi_id;
        }
        target.unit_id = org.organisasi_kode != null ? String(org.organisasi_kode) : null;
        return;
    }

    if (hasOrgCol) {
        target.organisasi_id = orgId;
    }
}

/** Picklist unit kerja aktif, di-scope instansi jabatan utama bila ada. */
export async function usulanOrganisasiPicklist(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    let instansiId: string | null = null;
    try {
        const struktur = await getStrukturUserContext(knex, { user_id: ctx.userId, flag: 'primary' });
        instansiId = struktur.instansi_id;
    } catch {
        instansiId = null;
    }
    return listOrganisasiPicklist(knex, { tenant_id: tenantId, instansi_id: instansiId });
}

/** Upsert baris usulan_detail. */
async function upsertDetail(
    knex: Knex,
    opts: {
        tenantId: string;
        usulanId: string;
        userId: string;
        detail: Record<string, unknown>;
        includeMissing: boolean;
    },
): Promise<void> {
    if (!(await knex.schema.hasTable('usulan_detail'))) {
        return;
    }
    const now = knex.fn.now();
    const payload: Record<string, unknown> = {
        updated_by: opts.userId,
        updated_at: now,
    };
    for (const col of USULAN_DETAIL_TEXT_COLS) {
        if (!opts.includeMissing && opts.detail[col] === undefined) {
            continue;
        }
        if (await knex.schema.hasColumn('usulan_detail', col)) {
            payload[col] = parseOptionalText(opts.detail[col]);
        }
    }
    const existing = await knex('usulan_detail').where({ usulan_id: opts.usulanId }).first();
    if (existing) {
        await knex('usulan_detail').where({ usulan_id: opts.usulanId }).update(payload);
        return;
    }
    await knex('usulan_detail').insert({
        usulan_id: opts.usulanId,
        tenant_id: opts.tenantId,
        ...payload,
        created_by: opts.userId,
        created_at: now,
    });
}

/** Angka opsional; kosong → null. */
function parseOptionalNumeric(value: unknown): number | null {
    if (value === null || value === undefined || String(value).trim() === '') {
        return null;
    }
    const n = Number(value);
    if (!Number.isFinite(n)) {
        throw errValidate(USULAN_MSG.CHECK_FAILED);
    }
    return n;
}

/** Teks opsional; kosong → null. */
function parseOptionalText(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return text === '' ? null : text;
}

/** Ganti set ruang lingkup + rincian milik satu usulan. */
async function replaceSetLingkup(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        usulanId: string;
        userId: string;
        lingkup: unknown[];
    },
): Promise<void> {
    const now = trx.fn.now();
    const keptLingkupIds: string[] = [];

    for (let i = 0; i < opts.lingkup.length; i += 1) {
        const raw = opts.lingkup[i];
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
            throw errValidate(USULAN_MSG.CHECK_FAILED);
        }
        const L = raw as Record<string, unknown>;
        let lingkupId = parseOptionalUuid(L.usulan_lingkup_id);
        if (lingkupId) {
            const owned = await trx('usulan_lingkup')
                .where({
                    usulan_lingkup_id: lingkupId,
                    usulan_id: opts.usulanId,
                    tenant_id: opts.tenantId,
                })
                .first();
            if (!owned) {
                lingkupId = null;
            }
        }
        if (!lingkupId) {
            lingkupId = randomUUID();
        }

        const lingkupPatch = {
            usulan_lingkup_nama: parseOptionalText(L.usulan_lingkup_nama),
            usulan_lingkup_uraian: parseOptionalText(L.usulan_lingkup_uraian),
            usulan_lingkup_urutan: i + 1,
            updated_by: opts.userId,
            updated_at: now,
        };
        const existingLingkup = await trx('usulan_lingkup').where({ usulan_lingkup_id: lingkupId }).first();
        if (existingLingkup) {
            await trx('usulan_lingkup').where({ usulan_lingkup_id: lingkupId }).update(lingkupPatch);
        } else {
            await trx('usulan_lingkup').insert({
                usulan_lingkup_id: lingkupId,
                tenant_id: opts.tenantId,
                usulan_id: opts.usulanId,
                ...lingkupPatch,
                created_by: opts.userId,
                created_at: now,
            });
        }
        keptLingkupIds.push(lingkupId);

        const itemsRaw = Array.isArray(L.items) ? L.items : [];
        const keptItemIds: string[] = [];
        for (let j = 0; j < itemsRaw.length; j += 1) {
            const itRaw = itemsRaw[j];
            if (itRaw === null || typeof itRaw !== 'object' || Array.isArray(itRaw)) {
                throw errValidate(USULAN_MSG.CHECK_FAILED);
            }
            const it = itRaw as Record<string, unknown>;
            let itemId = parseOptionalUuid(it.usulan_lingkup_item_id);
            if (itemId) {
                const ownedItem = await trx('usulan_lingkup_item')
                    .where({
                        usulan_lingkup_item_id: itemId,
                        usulan_lingkup_id: lingkupId,
                        tenant_id: opts.tenantId,
                    })
                    .first();
                if (!ownedItem) {
                    itemId = null;
                }
            }
            if (!itemId) {
                itemId = randomUUID();
            }

            const qty = parseOptionalNumeric(it.usulan_lingkup_item_qty);
            const harga = parseOptionalNumeric(it.usulan_lingkup_item_harga_satuan);
            if (qty !== null && qty < 0) {
                throw errValidate(USULAN_MSG.LINGKUP_ITEM_INCOMPLETE);
            }
            if (harga !== null && harga < 0) {
                throw errValidate(USULAN_MSG.LINGKUP_HARGA_INVALID);
            }
            const subtotal = computeItemSubtotal(qty, harga);
            const itemPatch = {
                usulan_lingkup_item_nama: parseOptionalText(it.usulan_lingkup_item_nama),
                usulan_lingkup_item_qty: qty,
                usulan_lingkup_item_satuan: parseOptionalText(it.usulan_lingkup_item_satuan),
                usulan_lingkup_item_harga_satuan: harga,
                usulan_lingkup_item_subtotal: subtotal,
                usulan_lingkup_item_urutan: j + 1,
                updated_by: opts.userId,
                updated_at: now,
            };
            const existingItem = await trx('usulan_lingkup_item').where({ usulan_lingkup_item_id: itemId }).first();
            if (existingItem) {
                await trx('usulan_lingkup_item').where({ usulan_lingkup_item_id: itemId }).update(itemPatch);
            } else {
                await trx('usulan_lingkup_item').insert({
                    usulan_lingkup_item_id: itemId,
                    tenant_id: opts.tenantId,
                    usulan_lingkup_id: lingkupId,
                    ...itemPatch,
                    created_by: opts.userId,
                    created_at: now,
                });
            }
            keptItemIds.push(itemId);
        }

        if (keptItemIds.length === 0) {
            await trx('usulan_lingkup_item').where({ usulan_lingkup_id: lingkupId }).del();
        } else {
            await trx('usulan_lingkup_item')
                .where({ usulan_lingkup_id: lingkupId })
                .whereNotIn('usulan_lingkup_item_id', keptItemIds)
                .del();
        }
    }

    if (keptLingkupIds.length === 0) {
        await trx('usulan_lingkup').where({ usulan_id: opts.usulanId, tenant_id: opts.tenantId }).del();
    } else {
        await trx('usulan_lingkup')
            .where({ usulan_id: opts.usulanId, tenant_id: opts.tenantId })
            .whereNotIn('usulan_lingkup_id', keptLingkupIds)
            .del();
    }
}

/** Hitung ulang usulan_hps dari SUM subtotal rincian. */
async function recalcUsulanHps(
    trx: Knex.Transaction,
    opts: { tenantId: string; usulanId: string; userId: string },
): Promise<number> {
    const rows = (await trx('usulan_lingkup_item as i')
        .join('usulan_lingkup as l', 'l.usulan_lingkup_id', 'i.usulan_lingkup_id')
        .where({ 'l.usulan_id': opts.usulanId, 'l.tenant_id': opts.tenantId })
        .select('i.usulan_lingkup_item_subtotal')) as Array<{ usulan_lingkup_item_subtotal?: unknown }>;
    const hps = sumLingkupHps(rows);
    await trx('usulan').where({ usulan_id: opts.usulanId }).update({
        usulan_hps: hps,
        updated_by: opts.userId,
        updated_at: trx.fn.now(),
    });
    return hps;
}

/** Muat pohon lingkup + item terurut. */
async function loadLingkupTree(knex: Knex, usulanId: string): Promise<
    Array<Record<string, unknown> & { items: Record<string, unknown>[] }>
> {
    if (!(await knex.schema.hasTable('usulan_lingkup'))) {
        return [];
    }
    const lingkup = (await knex('usulan_lingkup')
        .where({ usulan_id: usulanId })
        .orderBy('usulan_lingkup_urutan', 'asc')) as Record<string, unknown>[];
    if (lingkup.length === 0) {
        return [];
    }
    const ids = lingkup.map((row) => String(row.usulan_lingkup_id));
    const items = (await knex.schema.hasTable('usulan_lingkup_item'))
        ? ((await knex('usulan_lingkup_item')
              .whereIn('usulan_lingkup_id', ids)
              .orderBy('usulan_lingkup_item_urutan', 'asc')) as Record<string, unknown>[])
        : [];
    return lingkup.map((row) => ({
        ...row,
        items: items.filter((it) => String(it.usulan_lingkup_id) === String(row.usulan_lingkup_id)),
    }));
}

/** Ringkasan buka modul + meta flag. */
export async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const planBinding = await loadPlanBinding(knex, tenantId);
    const timAmbang = await loadTimOtomatisAmbang(knex, tenantId);

    let total = 0;
    if (await knex.schema.hasTable('usulan')) {
        const countRow = await knex('usulan').where({ tenant_id: tenantId }).count({ c: '*' }).first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        request_form: flags.request_form,
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        usulan_hps_tim_otomatis: timAmbang,
        total_usulan: total,
        standalone_active: flags.request_form === 'standalone_form',
    };
}

/** Daftar usulan paginasi. */
export async function usulanList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unitId = String(params.unit_id ?? '').trim();
    const status = String(params.usulan_status ?? params.status ?? '').trim();

    let q = knex('usulan').where({ tenant_id: tenantId });
    if (unitId !== '') {
        q = q.andWhere({ unit_id: unitId });
    }
    if (status !== '') {
        q = q.andWhere({ usulan_status: status });
    }
    const kwCols = ['usulan_judul', 'usulan_deskripsi', 'unit_id'];
    if (await knex.schema.hasColumn('usulan', 'usulan_nomor')) {
        kwCols.push('usulan_nomor');
    }
    q = applyKeywordIlike(q, keyword, kwCols);

    const countRow = await q.clone().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = (await q
        .clone()
        .orderBy('updated_at', 'desc')
        .limit(limit)
        .offset(offset)
        .select('*')) as Record<string, unknown>[];

    const synced = [];
    for (const row of rows) {
        synced.push(await syncApprovalStatus(knex, ctx, tenantId, row));
    }

    return {
        ...listResponse(synced, total, page, limit),
        summary: {
            plan_type: flags.plan_type,
            plan_binding: await loadPlanBinding(knex, tenantId),
            request_form: flags.request_form,
        },
    };
}

/** Detail usulan + anak. */
export async function usulanGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const usulanId = requireUuid(params.usulan_id);
    let row = await fetchUsulan(knex, tenantId, usulanId);
    row = await syncApprovalStatus(knex, ctx, tenantId, row);

    const detail = (await knex.schema.hasTable('usulan_detail'))
        ? await knex('usulan_detail').where({ usulan_id: usulanId }).first()
        : null;
    const dokumen = (await knex.schema.hasTable('usulan_dokumen'))
        ? await knex('usulan_dokumen').where({ usulan_id: usulanId }).orderBy('created_at', 'desc')
        : [];
    const tim = (await knex.schema.hasTable('usulan_tim'))
        ? await knex('usulan_tim').where({ usulan_id: usulanId }).orderBy('created_at', 'asc')
        : [];
    let vendors: unknown[] = [];
    if (await knex.schema.hasTable('usulan_vendor')) {
        if (await knex.schema.hasTable('vendor')) {
            vendors = await knex('usulan_vendor as uv')
                .leftJoin('vendor as v', 'v.vendor_id', 'uv.vendor_id')
                .where({ 'uv.usulan_id': usulanId })
                .select(
                    'uv.*',
                    'v.vendor_nama',
                    'v.vendor_npwp',
                    'v.vendor_status',
                )
                .orderBy('uv.created_at', 'asc');
        } else {
            vendors = await knex('usulan_vendor').where({ usulan_id: usulanId }).orderBy('created_at', 'asc');
        }
    }

    let metode: Record<string, unknown> | null = null;
    if (row.metode_id && (await knex.schema.hasTable(MD_TABLE.metode))) {
        metode =
            ((await knex(MD_TABLE.metode)
                .where({ metode_id: row.metode_id, tenant_id: tenantId })
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    let rencanaItem: Record<string, unknown> | null = null;
    if (row.rencana_item_id && (await knex.schema.hasTable('rencana_item'))) {
        if (await knex.schema.hasTable('rencana')) {
            rencanaItem =
                ((await knex('rencana_item as ri')
                    .leftJoin('rencana as r', 'r.rencana_id', 'ri.rencana_id')
                    .where({ 'ri.rencana_item_id': row.rencana_item_id, 'ri.tenant_id': tenantId })
                    .select(
                        'ri.*',
                        'r.rencana_tipe',
                        'r.rencana_tahun',
                        'r.unit_id as rencana_unit_id',
                    )
                    .first()) as Record<string, unknown> | undefined) ?? null;
        } else {
            rencanaItem =
                ((await knex('rencana_item')
                    .where({ rencana_item_id: row.rencana_item_id, tenant_id: tenantId })
                    .first()) as Record<string, unknown> | undefined) ?? null;
        }
    }

    let jenisPengadaan: Record<string, unknown> | null = null;
    if (row.jenis_pengadaan_id && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan))) {
        jenisPengadaan =
            ((await knex(MD_TABLE.jenisPengadaan)
                .where({ jenis_pengadaan_id: row.jenis_pengadaan_id, tenant_id: tenantId })
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    const flags = await loadFlags(knex, tenantId);
    const lingkup = await loadLingkupTree(knex, usulanId);
    return {
        ...row,
        detail: detail ?? null,
        lingkup,
        dokumen,
        tim,
        vendors,
        metode,
        rencana_item: rencanaItem,
        jenis_pengadaan: jenisPengadaan,
        plan_type: flags.plan_type,
        plan_binding: await loadPlanBinding(knex, tenantId),
        request_form: flags.request_form,
    };
}

/** Buat usulan draft (+ detail opsional). */
export async function usulanInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const judul = requireText(params.usulan_judul, USULAN_MSG.JUDUL_REQUIRED);
    const metodeId = parseOptionalUuid(params.metode_id);
    const hasLingkup = await knex.schema.hasTable('usulan_lingkup');
    const hps = hasLingkup ? 0 : parseOptionalHps(params.usulan_hps);
    const unitId = String(params.unit_id ?? '').trim() || null;
    const rencanaItemId = parseOptionalUuid(params.rencana_item_id);
    const prinsipId = parseOptionalUuid(params.prinsip_id);
    const anggaranId = parseOptionalUuid(params.anggaran_id);
    assertPrakondisiRefs(flags, prinsipId, anggaranId);
    const deskripsi = String(params.usulan_deskripsi ?? '').trim() || null;

    if (metodeId && (await knex.schema.hasTable(MD_TABLE.metode))) {
        const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first();
        if (!metode) {
            throw errValidate(USULAN_MSG.METODE_REQUIRED);
        }
    }

    const usulanId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        usulan_id: usulanId,
        tenant_id: tenantId,
        unit_id: unitId,
        metode_id: metodeId,
        rencana_item_id: rencanaItemId,
        prinsip_id: prinsipId,
        anggaran_id: anggaranId,
        usulan_judul: judul,
        usulan_deskripsi: deskripsi,
        usulan_hps: hps,
        usulan_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (await hasSaldoReservedCol(knex)) {
        row.usulan_saldo_reserved = false;
    }
    await applyHeaderIdentitas(knex, row, params, 'insert');
    await applyOrganisasiAndUnit(knex, tenantId, row, params, 'insert', ctx);

    try {
        await knex.transaction(async (trx) => {
            await trx('usulan').insert(row);
            const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
            await upsertDetail(trx, {
                tenantId,
                usulanId,
                userId: ctx.userId,
                includeMissing: true,
                detail: {
                    usulan_justifikasi: detailIn.usulan_justifikasi ?? null,
                    usulan_penunjukan_ke: detailIn.usulan_penunjukan_ke ?? null,
                    usulan_potensi_kenaikan_harga: detailIn.usulan_potensi_kenaikan_harga ?? null,
                    usulan_target_pelaksanaan: detailIn.usulan_target_pelaksanaan ?? null,
                    usulan_jangka_waktu: detailIn.usulan_jangka_waktu ?? null,
                    usulan_jenis_kontrak: detailIn.usulan_jenis_kontrak ?? null,
                    usulan_cara_pembayaran: detailIn.usulan_cara_pembayaran ?? null,
                    usulan_tkdn: detailIn.usulan_tkdn ?? null,
                    usulan_pic_teknis: detailIn.usulan_pic_teknis ?? null,
                },
            });
            if (hasLingkup) {
                const rawLingkup = params.lingkup;
                const list = clampLingkupListForJenisKontrak(
                    Array.isArray(rawLingkup) ? rawLingkup : [],
                    detailIn.usulan_jenis_kontrak,
                );
                await replaceSetLingkup(trx, {
                    tenantId,
                    usulanId,
                    userId: ctx.userId,
                    lingkup: list,
                });
                await recalcUsulanHps(trx, { tenantId, usulanId, userId: ctx.userId });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'usulan', usulanId, 'insert', null, row);

    return {
        result: { ok: true, usulan_id: usulanId },
        message: 'Usulan berhasil dibuat.',
    };
}

/** Ubah usulan draft/dikembalikan. */
export async function usulanUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const before = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(before.usulan_status);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.usulan_judul !== undefined) {
        patch.usulan_judul = requireText(params.usulan_judul, USULAN_MSG.JUDUL_REQUIRED);
    }
    if (params.usulan_deskripsi !== undefined) {
        patch.usulan_deskripsi = String(params.usulan_deskripsi ?? '').trim() || null;
    }
    const hasLingkup = await knex.schema.hasTable('usulan_lingkup');
    if (params.usulan_hps !== undefined && !hasLingkup) {
        patch.usulan_hps = parseOptionalHps(params.usulan_hps);
    }
    if (params.metode_id !== undefined) {
        patch.metode_id = parseOptionalUuid(params.metode_id);
        if (patch.metode_id && (await knex.schema.hasTable(MD_TABLE.metode))) {
            const metode = await knex(MD_TABLE.metode)
                .where({ metode_id: patch.metode_id, tenant_id: tenantId })
                .first();
            if (!metode) {
                throw errValidate(USULAN_MSG.METODE_REQUIRED);
            }
        }
    }
    if (params.unit_id !== undefined) {
        patch.unit_id = String(params.unit_id ?? '').trim() || null;
    }
    if (params.rencana_item_id !== undefined) {
        patch.rencana_item_id = parseOptionalUuid(params.rencana_item_id);
    }
    if (params.prinsip_id !== undefined) {
        patch.prinsip_id = parseOptionalUuid(params.prinsip_id);
    }
    if (params.anggaran_id !== undefined) {
        patch.anggaran_id = parseOptionalUuid(params.anggaran_id);
    }
    await applyHeaderIdentitas(knex, patch, params, 'update');
    await applyOrganisasiAndUnit(knex, tenantId, patch, params, 'update', ctx);

    const nextPrinsipId = params.prinsip_id !== undefined
        ? parseOptionalUuid(params.prinsip_id)
        : parseOptionalUuid(before.prinsip_id);
    const nextAnggaranId = params.anggaran_id !== undefined
        ? parseOptionalUuid(params.anggaran_id)
        : parseOptionalUuid(before.anggaran_id);
    assertPrakondisiRefs(flags, nextPrinsipId, nextAnggaranId);

    try {
        await knex.transaction(async (trx) => {
            await trx('usulan').where({ usulan_id: usulanId }).update(patch);
            if (params.detail !== undefined || params.usulan_justifikasi !== undefined) {
                const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
                await upsertDetail(trx, {
                    tenantId,
                    usulanId,
                    userId: ctx.userId,
                    includeMissing: false,
                    detail: detailIn,
                });
            }
            if (hasLingkup && params.lingkup !== undefined) {
                if (!Array.isArray(params.lingkup)) {
                    throw errValidate(USULAN_MSG.CHECK_FAILED);
                }
                const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
                await replaceSetLingkup(trx, {
                    tenantId,
                    usulanId,
                    userId: ctx.userId,
                    lingkup: clampLingkupListForJenisKontrak(
                        params.lingkup,
                        detailIn.usulan_jenis_kontrak,
                    ),
                });
            }
            if (hasLingkup) {
                await recalcUsulanHps(trx, { tenantId, usulanId, userId: ctx.userId });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchUsulan(knex, tenantId, usulanId);
    await audit(knex, ctx, tenantId, 'usulan', usulanId, 'update', before, after);

    return {
        result: { ok: true, usulan_id: usulanId },
        message: 'Usulan berhasil diperbarui.',
    };
}

/** Submit: validasi + reserve saldo + startApproval + status pending. */
export async function usulanSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const before = await fetchUsulan(knex, tenantId, usulanId);
    const status = String(before.usulan_status ?? '') as UsulanStatus;
    if (!(USULAN_SUBMITTABLE_STATUS as readonly string[]).includes(status)) {
        throw errValidate(USULAN_MSG.STATUS_SUBMIT);
    }

    const judul = requireText(before.usulan_judul, USULAN_MSG.JUDUL_REQUIRED);
    const metodeId = parseOptionalUuid(before.metode_id);
    const detail = (await knex.schema.hasTable('usulan_detail'))
        ? await knex('usulan_detail').where({ usulan_id: usulanId }).first()
        : null;
    let hps: number;
    let lingkupTree: Array<Record<string, unknown> & { items: Record<string, unknown>[] }> = [];
    if (await knex.schema.hasTable('usulan_lingkup')) {
        lingkupTree = await loadLingkupTree(knex, usulanId);
        assertLingkupForSubmit(lingkupTree, {
            jenisKontrak: (detail as { usulan_jenis_kontrak?: unknown } | null)?.usulan_jenis_kontrak,
        });
        const flatItems = lingkupTree.flatMap((row) => row.items);
        hps = requireHps(sumLingkupHps(flatItems));
    } else {
        hps = requireHps(before.usulan_hps);
    }
    const rencanaItemId = parseOptionalUuid(before.rencana_item_id);
    const prinsipId = parseOptionalUuid(before.prinsip_id);
    const anggaranId = parseOptionalUuid(before.anggaran_id);
    assertPrakondisiRefs(flags, prinsipId, anggaranId);
    await verifyPrakondisiSigned(knex, tenantId, flags, prinsipId, anggaranId);
    const planBinding = await loadPlanBinding(knex, tenantId);

    let metodeKode = '';
    if (metodeId && (await knex.schema.hasTable(MD_TABLE.metode))) {
        const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first();
        if (!metode) {
            throw errValidate(USULAN_MSG.METODE_REQUIRED);
        }
        metodeKode = String((metode as { metode_kode?: unknown }).metode_kode ?? '');
    }

    assertJustifikasiIfPenunjukan(
        metodeKode,
        (detail as { usulan_justifikasi?: unknown } | null)?.usulan_justifikasi,
    );

    let saldo: number | null = null;
    if (rencanaItemId && (await knex.schema.hasTable('rencana_item'))) {
        const item = await knex('rencana_item')
            .where({ rencana_item_id: rencanaItemId, tenant_id: tenantId })
            .first();
        if (item) {
            saldo = Number((item as { rencana_item_saldo?: unknown }).rencana_item_saldo);
        }
    }

    const multiRaw = params.rencana_item_ids;
    const multipleItemIds = Array.isArray(multiRaw)
        ? multiRaw.map((x) => String(x))
        : typeof multiRaw === 'string' && multiRaw.trim() !== ''
          ? multiRaw.split(',').map((x) => x.trim())
          : [];

    const pagu = validatePaguBinding({
        planType: flags.plan_type,
        planBinding,
        hps,
        rencanaItemId,
        saldo,
        multipleItemIds,
    });
    if (pagu.block) {
        throw errValidate(pagu.warning || USULAN_MSG.PAGU_EXCEEDED);
    }

    const reservedCol = await hasSaldoReservedCol(knex);
    const dokumen = (await knex.schema.hasTable('usulan_dokumen'))
        ? await knex('usulan_dokumen').where({ usulan_id: usulanId })
        : [];
    const tim = (await knex.schema.hasTable('usulan_tim'))
        ? await knex('usulan_tim').where({ usulan_id: usulanId })
        : [];
    const vendors = (await knex.schema.hasTable('usulan_vendor'))
        ? await knex('usulan_vendor').where({ usulan_id: usulanId })
        : [];

    try {
        await knex.transaction(async (trx) => {
            if (pagu.shouldReserve && rencanaItemId) {
                await reserveSaldo(trx, {
                    tenantId,
                    usulanId,
                    rencanaItemId,
                    hps,
                    userId: ctx.userId,
                    hasReservedCol: reservedCol,
                });
            }

            await startApproval(trx, ctx as unknown as EprocCtx, {
                tipeDokumen: 'usulan',
                dokumenId: usulanId,
                snapshot: {
                    usulan: { ...before, usulan_judul: judul, usulan_hps: hps },
                    detail,
                    lingkup: lingkupTree,
                    dokumen,
                    tim,
                    vendors,
                },
            });

            const now = trx.fn.now();
            await trx('usulan').where({ usulan_id: usulanId }).update({
                usulan_status: 'pending',
                updated_by: ctx.userId,
                updated_at: now,
            });
        });
    } catch (err) {
        mapApprovalMatrixError(err);
    }

    await audit(knex, ctx, tenantId, 'usulan', usulanId, 'submit', before, {
        ...before,
        usulan_status: 'pending',
    });

    return {
        result: {
            ok: true,
            usulan_id: usulanId,
            usulan_status: 'pending',
            warning: pagu.warning ?? null,
            saldo_reserved: pagu.shouldReserve,
        },
        message: pagu.warning
            ? `Usulan diajukan untuk persetujuan. Catatan: ${pagu.warning}`
            : 'Usulan diajukan untuk persetujuan.',
    };
}

/** Sinkron anggota tim manual (jangan hapus otomatis kecuali clear_otomatis). */
export async function usulanTimSync(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_tim');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const membersRaw = params.members ?? params.tim ?? [];
    if (!Array.isArray(membersRaw)) {
        throw errValidate(USULAN_MSG.TIM_REQUIRED);
    }
    const clearOtomatis = params.clear_otomatis === true || params.clear_otomatis === 1;

    const members: { user_id: string; usulan_tim_peran: string }[] = [];
    for (const m of membersRaw) {
        const row = m as Record<string, unknown>;
        const uid = requireText(row.user_id, USULAN_MSG.TIM_REQUIRED);
        const peran = requireText(row.usulan_tim_peran ?? row.peran ?? 'anggota', USULAN_MSG.TIM_REQUIRED);
        members.push({ user_id: uid, usulan_tim_peran: peran });
    }

    const now = knex.fn.now();
    await knex.transaction(async (trx) => {
        let delQ = trx('usulan_tim').where({ usulan_id: usulanId, tenant_id: tenantId });
        if (!clearOtomatis) {
            delQ = delQ.andWhere({ usulan_tim_otomatis: false });
        }
        await delQ.del();

        for (const m of members) {
            const exists = await trx('usulan_tim')
                .where({ usulan_id: usulanId, user_id: m.user_id })
                .first();
            if (exists) {
                await trx('usulan_tim')
                    .where({ usulan_tim_id: (exists as { usulan_tim_id: string }).usulan_tim_id })
                    .update({
                        usulan_tim_peran: m.usulan_tim_peran,
                        usulan_tim_otomatis: false,
                        updated_by: ctx.userId,
                        updated_at: now,
                    });
                continue;
            }
            await trx('usulan_tim').insert({
                usulan_tim_id: randomUUID(),
                tenant_id: tenantId,
                usulan_id: usulanId,
                user_id: m.user_id,
                usulan_tim_peran: m.usulan_tim_peran,
                usulan_tim_otomatis: false,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        }
    });

    const tim = await knex('usulan_tim').where({ usulan_id: usulanId }).orderBy('created_at', 'asc');
    await audit(knex, ctx, tenantId, 'usulan_tim', usulanId, 'sync', null, tim);

    return {
        result: { ok: true, usulan_id: usulanId, tim },
        message: 'Tim usulan disinkronkan.',
    };
}

/** Undang vendor aktif. */
export async function usulanVendorAdd(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_vendor');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const vendorId = requireUuid(params.vendor_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    if (!(await knex.schema.hasTable('vendor'))) {
        throw errValidate(USULAN_MSG.VENDOR_NOT_FOUND);
    }
    const vendor = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!vendor) {
        throw errValidate(USULAN_MSG.VENDOR_NOT_FOUND);
    }
    if (String((vendor as { vendor_status?: unknown }).vendor_status) !== 'active') {
        throw errValidate(USULAN_MSG.VENDOR_INACTIVE);
    }

    const id = randomUUID();
    const now = knex.fn.now();
    try {
        await knex('usulan_vendor').insert({
            usulan_vendor_id: id,
            tenant_id: tenantId,
            usulan_id: usulanId,
            vendor_id: vendorId,
            usulan_vendor_diundang_pada: now,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'usulan_vendor', id, 'add', null, { usulan_id: usulanId, vendor_id: vendorId });

    return {
        result: { ok: true, usulan_vendor_id: id, vendor_id: vendorId },
        message: 'Penyedia diundang ke usulan.',
    };
}

/** Hapus undangan vendor. */
export async function usulanVendorRemove(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_vendor');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const uvId = parseOptionalUuid(params.usulan_vendor_id);
    const vendorId = parseOptionalUuid(params.vendor_id);
    if (!uvId && !vendorId) {
        throw errValidate(USULAN_MSG.REQUIRED_FIELD);
    }

    let q = knex('usulan_vendor').where({ usulan_id: usulanId, tenant_id: tenantId });
    if (uvId) {
        q = q.andWhere({ usulan_vendor_id: uvId });
    } else if (vendorId) {
        q = q.andWhere({ vendor_id: vendorId });
    }
    const before = await q.clone().first();
    if (!before) {
        throw errValidate(USULAN_MSG.NOT_FOUND);
    }
    await q.del();
    await audit(
        knex,
        ctx,
        tenantId,
        'usulan_vendor',
        String((before as { usulan_vendor_id: string }).usulan_vendor_id),
        'remove',
        before,
        null,
    );

    return {
        result: { ok: true },
        message: 'Undangan penyedia dihapus.',
    };
}

/** Daftar lampiran. */
export async function usulanDokumenList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_dokumen');
    const tenantId = tenantOf(ctx);
    const usulanId = requireUuid(params.usulan_id);
    await fetchUsulan(knex, tenantId, usulanId);
    const rows = await knex('usulan_dokumen')
        .where({ usulan_id: usulanId, tenant_id: tenantId })
        .orderBy('created_at', 'desc');
    return rows;
}

/** Tambah lampiran (URL/meta — unggah file di luar scope). */
export async function usulanDokumenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_dokumen');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const jenis = requireText(params.usulan_dokumen_jenis, USULAN_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params.usulan_dokumen_url, USULAN_MSG.DOKUMEN_REQUIRED);
    const nama = String(params.usulan_dokumen_nama ?? '').trim() || null;

    const id = randomUUID();
    const now = knex.fn.now();
    const row = {
        usulan_dokumen_id: id,
        tenant_id: tenantId,
        usulan_id: usulanId,
        usulan_dokumen_jenis: jenis,
        usulan_dokumen_url: url,
        usulan_dokumen_nama: nama,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    await knex('usulan_dokumen').insert(row);
    await audit(knex, ctx, tenantId, 'usulan_dokumen', id, 'insert', null, row);

    return {
        result: { ok: true, usulan_dokumen_id: id },
        message: 'Lampiran ditambahkan.',
    };
}

/** Hapus lampiran. */
export async function usulanDokumenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'usulan_dokumen');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const usulanId = requireUuid(params.usulan_id);
    const header = await fetchUsulan(knex, tenantId, usulanId);
    assertEditableStatus(header.usulan_status, USULAN_MSG.STATUS_MUTATE_CHILD);

    const dokumenId = requireUuid(params.usulan_dokumen_id);
    const before = await knex('usulan_dokumen')
        .where({ usulan_dokumen_id: dokumenId, usulan_id: usulanId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(USULAN_MSG.NOT_FOUND);
    }
    await knex('usulan_dokumen').where({ usulan_dokumen_id: dokumenId }).del();
    await audit(knex, ctx, tenantId, 'usulan_dokumen', dokumenId, 'delete', before, null);

    return {
        result: { ok: true },
        message: 'Lampiran dihapus.',
    };
}

/** Picklist metode aktif tenant. */
export async function usulanMetodePicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.metode);
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(MD_TABLE.metode).where({ tenant_id: tenantId });
    if (await knex.schema.hasColumn(MD_TABLE.metode, 'metode_aktif')) {
        q = q.andWhere({ metode_aktif: true });
    }
    q = applyKeywordIlike(q, keyword, ['metode_nama', 'metode_kode']);
    const rows = await q
        .clone()
        .orderBy('metode_nama', 'asc')
        .limit(100)
        .select('metode_id', 'metode_kode', 'metode_nama');
    return rows;
}

/** Picklist jenis pengadaan tenant (baca lokal). */
export async function usulanJenisPengadaanPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.jenisPengadaan;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ tenant_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['jenis_pengadaan_nama']);
    const rows = await q
        .clone()
        .orderBy('jenis_pengadaan_nama', 'asc')
        .limit(100)
        .select('jenis_pengadaan_id', 'jenis_pengadaan_nama');
    return rows;
}

/** Picklist jenis kontrak tenant (kode + flag sistem). */
export async function usulanJenisKontrakPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.jenisKontrak;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ tenant_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['jenis_kontrak_kode', 'jenis_kontrak']);
    const rows = await q
        .clone()
        .orderBy('jenis_kontrak', 'asc')
        .limit(100)
        .select(
            'jenis_kontrak_id',
            'jenis_kontrak_kode',
            'jenis_kontrak',
            'is_boq',
            'is_milestone',
            'is_kpi',
            'is_po_turunan',
        );
    return rows;
}

/** Picklist vendor active. */
export async function usulanVendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'vendor');
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex('vendor').where({ tenant_id: tenantId, vendor_status: 'active' });
    q = applyKeywordIlike(q, keyword, ['vendor_nama', 'vendor_npwp']);
    const rows = await q
        .clone()
        .orderBy('vendor_nama', 'asc')
        .limit(100)
        .select('vendor_id', 'vendor_nama', 'vendor_npwp', 'vendor_status');
    return rows;
}

/** Picklist item rencana berstatus dikirim untuk ikatan pagu. */
export async function usulanRencanaItemPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('rencana_item'))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const keyword = String(params.keyword ?? '').trim();
    const hasItemStatus = await knex.schema.hasColumn('rencana_item', 'rencana_item_status');

    let q = knex('rencana_item as ri')
        .join('rencana as r', 'r.rencana_id', 'ri.rencana_id')
        .where({ 'ri.tenant_id': tenantId });
    if (hasItemStatus) {
        q = q.andWhere({ 'ri.rencana_item_status': 'dikirim' });
    } else {
        q = q.andWhere({ 'r.rencana_status': 'aktif' });
    }
    if (flags.plan_type !== 'none') {
        q = q.andWhere({ 'r.rencana_tipe': flags.plan_type });
    }
    q = applyKeywordIlike(q, keyword, ['ri.rencana_item_nama', 'ri.rencana_item_unit', 'r.unit_id']);
    const selectCols: string[] = [
        'ri.rencana_item_id',
        'ri.rencana_item_nama',
        'ri.rencana_item_pagu',
        'ri.rencana_item_saldo',
        'r.rencana_tahun',
        'r.unit_id',
        'r.rencana_tipe',
    ];
    const rupCols = [
        'rencana_item_unit',
        'jenis_pengadaan_id',
        'metode_id',
        'rencana_item_lokasi',
        'rencana_item_uraian',
        'rencana_item_sumber_anggaran',
        'rencana_item_kode_anggaran',
        'rencana_item_jenis_kontrak',
        'rencana_item_pic',
        'rencana_item_tgl_mulai_pelaksanaan',
        'rencana_item_tgl_selesai',
    ];
    if (await knex.schema.hasColumn('rencana_item', 'rencana_item_lokasi')) {
        for (const col of rupCols) {
            selectCols.push(`ri.${col}`);
        }
    }
    const rows = await q.clone().orderBy('ri.rencana_item_nama', 'asc').limit(100).select(selectCols);
    return rows;
}
