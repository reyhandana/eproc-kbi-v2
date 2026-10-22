import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    PLAN_ITEM_STATUS_MENUNGGU,
    PLAN_ITEM_STATUS_SIAP,
    syncPlanItemApproval,
} from './eprocPlanApproval.js';
import { startApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import {
    approvalStepsToAktivitas,
    loadRequestAktivitas,
    mergeAktivitas,
} from './eprocApprovalView.js';
import {
    REQUEST_TIPE_DOKUMEN,
    hasSaldoReservedCol,
    loadRequestApprovalTimeline,
    releaseSaldoIfNeeded,
    syncRequestApproval,
} from './eprocRequestApproval.js';
import { loadFlags } from './eprocFlags.js';
import { alokasiStatus, PROC_REQ_STATUS_LEPAS_ALOKASI } from './eprocProcReqHelpers.js';
import { loadRequestPaketAktivitas } from './eprocProcReqApproval.js';
import { listMdItemPicklist } from './eprocMdItemService.js';
import { MD_TABLE } from './eprocMdHelpers.js';
import { getStrukturUserContext, listOrganisasiPicklist, STR_TABLE } from './eprocStruktur.js';
import { resolveTenantId, type EprocCtx } from './eprocTenant.js';
import { saveRequestFile, validateRequestUpload } from './requestFileStorage.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from './fwModuleHelpers.js';
import { errValidate } from './fwUserFacingErrors.js';
import {
    assertEditableStatus,
    assertRequestDeletable,
    formatRequestKode,
    resolveRequestSort,
    assertJustifikasiIfPenunjukan,
    assertLingkupForSubmit,
    assertPrakondisiRefs,
    assertStandaloneRequestForm,
    clampLingkupListForJenisKontrak,
    computeItemSubtotal,
    computeSaldoAfterReserve,
    REQUEST_MSG,
    isPgCheckViolation,
    isPgUniqueViolation,
    loadPlanBinding,
    loadTimOtomatisAmbang,
    mapApprovalMatrixError,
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
    type RequestStatus,
} from './eprocRequestHelpers.js';

/** Logika domain request — dipakai handler list / edit / view. */

/** Context dispatcher yang dipakai service request (list / edit / view). */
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
        throw errValidate(REQUEST_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(REQUEST_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error unik/CHECK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err) || isPgCheckViolation(err)) {
        throw errValidate(REQUEST_MSG.CHECK_FAILED);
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

/** Ambil header request milik tenant atau 422. */
async function fetchRequest(
    knex: Knex,
    tenantId: string,
    requestId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('request').where({ request_id: requestId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(REQUEST_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Reservasi pagu: kurangi saldo item + tandai request. */
async function reserveSaldo(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        requestId: string;
        planItemId: string;
        hps: number;
        userId: string;
        hasReservedCol: boolean;
    },
): Promise<void> {
    const item = await trx('plan_item')
        .where({ plan_item_id: opts.planItemId, tenant_id: opts.tenantId })
        .forUpdate()
        .first();
    if (!item) {
        throw errValidate(REQUEST_MSG.RENCANA_ITEM_NOT_FOUND);
    }
    const saldo = Number((item as { plan_item_saldo?: unknown }).plan_item_saldo);
    const next = computeSaldoAfterReserve(saldo, opts.hps);
    if (next < 0) {
        throw errValidate(REQUEST_MSG.PAGU_EXCEEDED);
    }
    const now = trx.fn.now();
    await trx('plan_item').where({ plan_item_id: opts.planItemId }).update({
        plan_item_saldo: next,
        updated_by: opts.userId,
        updated_at: now,
    });
    if (opts.hasReservedCol) {
        await trx('request').where({ request_id: opts.requestId }).update({
            request_saldo_reserved: true,
            updated_by: opts.userId,
            updated_at: now,
        });
    }
}

/** Kolom teks identitas di header request (selain tanggal / FK / pagu). */
const USULAN_HEADER_TEXT_COLS = [
    'request_nomor',
    'request_pic',
    'request_kategori',
    'request_prioritas',
    'request_lokasi',
    'request_sumber_anggaran',
    'request_kode_anggaran',
] as const;

/** Kolom teks di request_detail termasuk pelaksanaan & kontrak. */
const USULAN_DETAIL_TEXT_COLS = [
    'request_justifikasi',
    'request_penunjukan_ke',
    'request_potensi_kenaikan_harga',
    'request_target_pelaksanaan',
    'request_jangka_waktu',
    'request_jenis_kontrak',
    'request_cara_pembayaran',
    'request_tkdn',
    'request_pic_teknis',
] as const;

/** Kolom tanggal di request_detail. */
const USULAN_DETAIL_DATE_COLS = ['request_tgl_mulai_pengadaan', 'request_tgl_selesai_pengadaan'] as const;

/** Isi kolom identitas header bila kolom ada di skema. */
async function applyHeaderIdentitas(
    knex: Knex,
    target: Record<string, unknown>,
    params: Record<string, unknown>,
    mode: 'insert' | 'update',
): Promise<void> {
    for (const col of USULAN_HEADER_TEXT_COLS) {
        // Nomor PR hanya ditetapkan server saat insert (nextRequestNomor); tidak boleh diubah lewat API.
        if (col === 'request_nomor') {
            continue;
        }
        if (mode === 'update' && params[col] === undefined) {
            continue;
        }
        if (await knex.schema.hasColumn('request', col)) {
            target[col] = parseOptionalText(params[col]);
        }
    }
    if (mode === 'insert' || params.request_tanggal !== undefined) {
        if (await knex.schema.hasColumn('request', 'request_tanggal')) {
            const ymd = parseOptionalDate(params.request_tanggal);
            target.request_tanggal = ymd;
        }
    }
    if (mode === 'insert' || params.request_tanggal_dibutuhkan !== undefined) {
        if (await knex.schema.hasColumn('request', 'request_tanggal_dibutuhkan')) {
            target.request_tanggal_dibutuhkan = parseOptionalDate(params.request_tanggal_dibutuhkan);
        }
    }
    if (mode === 'insert' || params.jenis_pengadaan_id !== undefined) {
        if (await knex.schema.hasColumn('request', 'jenis_pengadaan_id')) {
            target.jenis_pengadaan_id = parseOptionalUuid(params.jenis_pengadaan_id);
        }
    }
    if (mode === 'insert' || params.request_pagu !== undefined) {
        if (await knex.schema.hasColumn('request', 'request_pagu')) {
            const pagu = parseOptionalNumeric(params.request_pagu);
            if (pagu != null && pagu < 0) {
                throw errValidate(REQUEST_MSG.CHECK_FAILED);
            }
            target.request_pagu = pagu;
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
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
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
            throw errValidate(REQUEST_MSG.UNIT_NOT_FOUND);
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
export async function requestOrganisasiPicklist(knex: Knex, ctx: Ctx) {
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

/** Upsert baris request_detail. */
async function upsertDetail(
    knex: Knex,
    opts: {
        tenantId: string;
        requestId: string;
        userId: string;
        detail: Record<string, unknown>;
        includeMissing: boolean;
    },
): Promise<void> {
    if (!(await knex.schema.hasTable('request_detail'))) {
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
        if (await knex.schema.hasColumn('request_detail', col)) {
            payload[col] = parseOptionalText(opts.detail[col]);
        }
    }
    for (const col of USULAN_DETAIL_DATE_COLS) {
        if (!opts.includeMissing && opts.detail[col] === undefined) {
            continue;
        }
        if (await knex.schema.hasColumn('request_detail', col)) {
            payload[col] = parseOptionalDate(opts.detail[col]);
        }
    }
    const existing = await knex('request_detail').where({ request_id: opts.requestId }).first();
    if (existing) {
        await knex('request_detail').where({ request_id: opts.requestId }).update(payload);
        return;
    }
    await knex('request_detail').insert({
        request_id: opts.requestId,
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
        throw errValidate(REQUEST_MSG.CHECK_FAILED);
    }
    return n;
}

/** Teks opsional; kosong → null. */
function parseOptionalText(value: unknown): string | null {
    const text = String(value ?? '').trim();
    return text === '' ? null : text;
}

/** Ganti set ruang lingkup + rincian milik satu request. */
async function replaceSetLingkup(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        requestId: string;
        userId: string;
        lingkup: unknown[];
    },
): Promise<void> {
    const now = trx.fn.now();
    const keptLingkupIds: string[] = [];
    const hasMdItemCol = await trx.schema.hasColumn('request_lingkup_item', 'item_id');
    const hasSpesCol = await trx.schema.hasColumn('request_lingkup_item', 'request_lingkup_item_spesifikasi');

    for (let i = 0; i < opts.lingkup.length; i += 1) {
        const raw = opts.lingkup[i];
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
            throw errValidate(REQUEST_MSG.CHECK_FAILED);
        }
        const L = raw as Record<string, unknown>;
        let lingkupId = parseOptionalUuid(L.request_lingkup_id);
        if (lingkupId) {
            const owned = await trx('request_lingkup')
                .where({
                    request_lingkup_id: lingkupId,
                    request_id: opts.requestId,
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
            request_lingkup_nama: parseOptionalText(L.request_lingkup_nama),
            request_lingkup_uraian: parseOptionalText(L.request_lingkup_uraian),
            request_lingkup_urutan: i + 1,
            updated_by: opts.userId,
            updated_at: now,
        };
        const existingLingkup = await trx('request_lingkup').where({ request_lingkup_id: lingkupId }).first();
        if (existingLingkup) {
            await trx('request_lingkup').where({ request_lingkup_id: lingkupId }).update(lingkupPatch);
        } else {
            await trx('request_lingkup').insert({
                request_lingkup_id: lingkupId,
                tenant_id: opts.tenantId,
                request_id: opts.requestId,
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
                throw errValidate(REQUEST_MSG.CHECK_FAILED);
            }
            const it = itRaw as Record<string, unknown>;
            let itemId = parseOptionalUuid(it.request_lingkup_item_id);
            if (itemId) {
                const ownedItem = await trx('request_lingkup_item')
                    .where({
                        request_lingkup_item_id: itemId,
                        request_lingkup_id: lingkupId,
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

            const qty = parseOptionalNumeric(it.request_lingkup_item_qty);
            const harga = parseOptionalNumeric(it.request_lingkup_item_harga_satuan);
            if (qty !== null && qty < 0) {
                throw errValidate(REQUEST_MSG.LINGKUP_ITEM_INCOMPLETE);
            }
            if (harga !== null && harga < 0) {
                throw errValidate(REQUEST_MSG.LINGKUP_HARGA_INVALID);
            }
            const subtotal = computeItemSubtotal(qty, harga);
            const itemPatch: Record<string, unknown> = {
                request_lingkup_item_nama: parseOptionalText(it.request_lingkup_item_nama),
                request_lingkup_item_qty: qty,
                request_lingkup_item_satuan: parseOptionalText(it.request_lingkup_item_satuan),
                request_lingkup_item_harga_satuan: harga,
                request_lingkup_item_subtotal: subtotal,
                request_lingkup_item_urutan: j + 1,
                updated_by: opts.userId,
                updated_at: now,
            };
            if (hasMdItemCol) {
                itemPatch.item_id = parseOptionalUuid(it.item_id);
            }
            if (hasSpesCol) {
                itemPatch.request_lingkup_item_spesifikasi = parseOptionalText(it.request_lingkup_item_spesifikasi);
            }
            const existingItem = await trx('request_lingkup_item').where({ request_lingkup_item_id: itemId }).first();
            if (existingItem) {
                await trx('request_lingkup_item').where({ request_lingkup_item_id: itemId }).update(itemPatch);
            } else {
                await trx('request_lingkup_item').insert({
                    request_lingkup_item_id: itemId,
                    tenant_id: opts.tenantId,
                    request_lingkup_id: lingkupId,
                    ...itemPatch,
                    created_by: opts.userId,
                    created_at: now,
                });
            }
            keptItemIds.push(itemId);
        }

        if (keptItemIds.length === 0) {
            await trx('request_lingkup_item').where({ request_lingkup_id: lingkupId }).del();
        } else {
            await trx('request_lingkup_item')
                .where({ request_lingkup_id: lingkupId })
                .whereNotIn('request_lingkup_item_id', keptItemIds)
                .del();
        }
    }

    if (keptLingkupIds.length === 0) {
        await trx('request_lingkup').where({ request_id: opts.requestId, tenant_id: opts.tenantId }).del();
    } else {
        await trx('request_lingkup')
            .where({ request_id: opts.requestId, tenant_id: opts.tenantId })
            .whereNotIn('request_lingkup_id', keptLingkupIds)
            .del();
    }
}

/** Normalisasi status usulan calon vendor. */
function parseCalonVendorStatus(value: unknown): 'terdaftar' | 'baru' {
    const s = String(value ?? '').trim().toLowerCase();
    return s === 'terdaftar' ? 'terdaftar' : 'baru';
}

/** Ganti set calon vendor usulan (preferensi unit) milik satu request. */
async function replaceSetCalonVendors(
    trx: Knex.Transaction,
    opts: {
        tenantId: string;
        requestId: string;
        userId: string;
        vendors: unknown[];
    },
): Promise<void> {
    if (!(await trx.schema.hasTable('request_vendor'))) {
        return;
    }
    const now = trx.fn.now();
    const hasNama = await trx.schema.hasColumn('request_vendor', 'request_vendor_nama');
    const hasStatus = await trx.schema.hasColumn('request_vendor', 'request_vendor_status');
    const hasEstimasi = await trx.schema.hasColumn('request_vendor', 'request_vendor_estimasi_harga');
    const hasQuotUrl = await trx.schema.hasColumn('request_vendor', 'request_vendor_quotation_url');
    const hasQuotNama = await trx.schema.hasColumn('request_vendor', 'request_vendor_quotation_nama');
    const hasAlasan = await trx.schema.hasColumn('request_vendor', 'request_vendor_alasan');
    const hasUrutan = await trx.schema.hasColumn('request_vendor', 'request_vendor_urutan');
    const hasVendorTable = await trx.schema.hasTable('vendor');

    const keptIds: string[] = [];
    for (let i = 0; i < opts.vendors.length; i += 1) {
        const raw = opts.vendors[i];
        if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
            throw errValidate(REQUEST_MSG.CHECK_FAILED);
        }
        const V = raw as Record<string, unknown>;
        const status = parseCalonVendorStatus(V.request_vendor_status ?? V.status);
        let vendorId = parseOptionalUuid(V.vendor_id);
        let nama = parseOptionalText(V.request_vendor_nama ?? V.vendor_nama);

        if (status === 'terdaftar') {
            if (!vendorId) {
                throw errValidate(REQUEST_MSG.CALON_VENDOR_TERDAFTAR);
            }
            if (hasVendorTable) {
                const vendor = await trx('vendor')
                    .where({ vendor_id: vendorId, tenant_id: opts.tenantId })
                    .first();
                if (!vendor) {
                    throw errValidate(REQUEST_MSG.VENDOR_NOT_FOUND);
                }
                if (String((vendor as { vendor_status?: unknown }).vendor_status) !== 'active') {
                    throw errValidate(REQUEST_MSG.VENDOR_INACTIVE);
                }
                if (!nama) {
                    nama = parseOptionalText((vendor as { vendor_nama?: unknown }).vendor_nama);
                }
            }
        } else {
            vendorId = null;
            if (!nama) {
                throw errValidate(REQUEST_MSG.CALON_VENDOR_NAMA);
            }
        }

        let rowId = parseOptionalUuid(V.request_vendor_id);
        if (rowId) {
            const owned = await trx('request_vendor')
                .where({
                    request_vendor_id: rowId,
                    request_id: opts.requestId,
                    tenant_id: opts.tenantId,
                })
                .first();
            if (!owned) {
                rowId = null;
            }
        }
        if (!rowId) {
            rowId = randomUUID();
        }

        const patch: Record<string, unknown> = {
            vendor_id: vendorId,
            updated_by: opts.userId,
            updated_at: now,
        };
        if (hasNama) patch.request_vendor_nama = nama;
        if (hasStatus) patch.request_vendor_status = status;
        if (hasEstimasi) {
            const est = parseOptionalNumeric(V.request_vendor_estimasi_harga);
            if (est != null && est < 0) {
                throw errValidate(REQUEST_MSG.CHECK_FAILED);
            }
            patch.request_vendor_estimasi_harga = est;
        }
        if (hasQuotUrl) patch.request_vendor_quotation_url = parseOptionalText(V.request_vendor_quotation_url);
        if (hasQuotNama) patch.request_vendor_quotation_nama = parseOptionalText(V.request_vendor_quotation_nama);
        if (hasAlasan) patch.request_vendor_alasan = parseOptionalText(V.request_vendor_alasan);
        if (hasUrutan) patch.request_vendor_urutan = i + 1;

        const existing = await trx('request_vendor').where({ request_vendor_id: rowId }).first();
        if (existing) {
            await trx('request_vendor').where({ request_vendor_id: rowId }).update(patch);
        } else {
            await trx('request_vendor').insert({
                request_vendor_id: rowId,
                tenant_id: opts.tenantId,
                request_id: opts.requestId,
                request_vendor_diundang_pada: now,
                ...patch,
                created_by: opts.userId,
                created_at: now,
            });
        }
        keptIds.push(rowId);
    }

    if (keptIds.length === 0) {
        await trx('request_vendor').where({ request_id: opts.requestId, tenant_id: opts.tenantId }).del();
    } else {
        await trx('request_vendor')
            .where({ request_id: opts.requestId, tenant_id: opts.tenantId })
            .whereNotIn('request_vendor_id', keptIds)
            .del();
    }
}

/** Hitung ulang request_hps dari SUM subtotal rincian. */
async function recalcRequestHps(
    trx: Knex.Transaction,
    opts: { tenantId: string; requestId: string; userId: string },
): Promise<number> {
    const rows = (await trx('request_lingkup_item as i')
        .join('request_lingkup as l', 'l.request_lingkup_id', 'i.request_lingkup_id')
        .where({ 'l.request_id': opts.requestId, 'l.tenant_id': opts.tenantId })
        .select('i.request_lingkup_item_subtotal')) as Array<{ request_lingkup_item_subtotal?: unknown }>;
    const hps = sumLingkupHps(rows);
    await trx('request').where({ request_id: opts.requestId }).update({
        request_hps: hps,
        updated_by: opts.userId,
        updated_at: trx.fn.now(),
    });
    return hps;
}

/** Muat pohon lingkup + item terurut (dipakai modul request-view & request-approval). */
export async function loadRequestLingkupTree(knex: Knex, requestId: string): Promise<
    Array<Record<string, unknown> & { items: Record<string, unknown>[] }>
> {
    if (!(await knex.schema.hasTable('request_lingkup'))) {
        return [];
    }
    const lingkup = (await knex('request_lingkup')
        .where({ request_id: requestId })
        .orderBy('request_lingkup_urutan', 'asc')) as Record<string, unknown>[];
    if (lingkup.length === 0) {
        return [];
    }
    const ids = lingkup.map((row) => String(row.request_lingkup_id));
    const items = (await knex.schema.hasTable('request_lingkup_item'))
        ? ((await knex('request_lingkup_item')
              .whereIn('request_lingkup_id', ids)
              .orderBy('request_lingkup_item_urutan', 'asc')) as Record<string, unknown>[])
        : [];
    return lingkup.map((row) => ({
        ...row,
        items: items.filter((it) => String(it.request_lingkup_id) === String(row.request_lingkup_id)),
    }));
}

/** Ringkasan buka modul + meta flag. */
export async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const planBinding = await loadPlanBinding(knex, tenantId);
    const timAmbang = await loadTimOtomatisAmbang(knex, tenantId);

    let total = 0;
    if (await knex.schema.hasTable('request')) {
        const countRow = await knex('request').where({ tenant_id: tenantId }).count({ c: '*' }).first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        request_form: flags.request_form,
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        request_hps_tim_otomatis: timAmbang,
        total_request: total,
        standalone_active: flags.request_form === 'standalone_form',
    };
}

/** Ekspresi SQL tahun request: tanggal pengajuan, fallback tanggal dibuat. */
const REQUEST_TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int';

/** Daftar request paginasi (filter, urutan server, ringkasan untuk kartu). */
export async function requestList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const unitId = String(params.organisasi_id ?? params.unit_id ?? '').trim();
    const jenisId = String(params.jenis_pengadaan_id ?? '').trim();
    const tahunRaw = String(params.tahun ?? '').trim();
    const statusRaw = String(params.request_status ?? params.status ?? '').trim().toLowerCase();

    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasNomor = await knex.schema.hasColumn('request', 'request_nomor');
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrgTable = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    const hasJenisCol = await knex.schema.hasColumn('request', 'jenis_pengadaan_id');
    const hasJenis = hasJenisCol && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan));
    const hasMetode = await knex.schema.hasTable(MD_TABLE.metode);

    let q = knex('request as r').where('r.tenant_id', tenantId);
    if (hasOrgTable) {
        q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
    }
    if (hasJenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'r.jenis_pengadaan_id');
    }
    if (hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as mt`, 'mt.metode_id', 'r.metode_id');
    }
    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) {
            throw errValidate(REQUEST_MSG.CHECK_FAILED);
        }
        q = q.whereRaw(
            hasTanggal ? `${REQUEST_TAHUN_SQL} = ?` : 'EXTRACT(YEAR FROM r.created_at)::int = ?',
            [tahun],
        );
    }
    if (unitId !== '') {
        // organisasi_id (uuid) atau kode unit lama (teks).
        if (hasOrgCol && /^[0-9a-f-]{36}$/i.test(unitId)) {
            q = q.andWhere('r.organisasi_id', unitId);
        } else {
            q = q.andWhere('r.unit_id', unitId);
        }
    }
    if (jenisId !== '' && hasJenisCol) {
        q = q.andWhere('r.jenis_pengadaan_id', requireUuid(jenisId));
    }
    const kwCols = ['r.request_judul', 'r.request_deskripsi', 'r.unit_id'];
    if (hasNomor) {
        kwCols.push('r.request_nomor');
    }
    q = applyKeywordIlike(q, keyword, kwCols);

    // Total HPS + hitungan per status untuk kartu ringkasan (tanpa filter status).
    const hpsRow = (await q.clone().clearSelect().clearOrder().sum({ s: 'r.request_hps' }).first()) as
        | Record<string, unknown>
        | undefined;
    const totalHps = Number(hpsRow?.s ?? 0);
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('r.request_status')
        .select('r.request_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countsRaw) {
        statusCounts[String(r.request_status)] = countNum(r);
    }

    if (statusRaw !== '') {
        q = q.andWhere('r.request_status', statusRaw);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveRequestSort(params.sort_field, params.sort_order, {
        hasJenis,
        hasUnit: hasOrgTable,
    });
    let ordered = q.clone();
    if (sort && !(sort.column === 'r.request_nomor' && !hasNomor) && !(sort.column === 'r.request_tanggal' && !hasTanggal)) {
        ordered = ordered.orderBy(sort.column, sort.dir).orderBy('r.request_id', 'asc');
    } else {
        ordered = ordered.orderBy('r.updated_at', 'desc');
    }
    const selectCols: (string | Knex.Raw)[] = ['r.*'];
    if (hasOrgTable) selectCols.push('org.organisasi_nama as unit_nama');
    if (hasJenis) selectCols.push('jp.jenis_pengadaan_nama');
    if (hasMetode) selectCols.push('mt.metode_nama');
    const rows = (await ordered.limit(limit).offset(offset).select(selectCols)) as Record<string, unknown>[];

    const synced = [];
    for (const row of rows) {
        synced.push(await syncRequestApproval(knex, ctx as unknown as EprocCtx, tenantId, row));
    }

    // Opsi filter: tahun, unit, dan jenis yang benar-benar dipakai request tenant.
    const tahunRows = (await knex('request as r')
        .where('r.tenant_id', tenantId)
        .distinct(
            knex.raw(
                `${hasTanggal ? REQUEST_TAHUN_SQL : 'EXTRACT(YEAR FROM r.created_at)::int'} as tahun`,
            ),
        )
        .orderBy('tahun', 'desc')) as Record<string, unknown>[];
    const tahunOptions = tahunRows.map((r) => Number(r.tahun)).filter((n) => Number.isFinite(n));
    let unitOptions: Record<string, unknown>[] = [];
    if (hasOrgTable) {
        unitOptions = (await knex('request as r')
            .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
            .where('r.tenant_id', tenantId)
            .distinct('org.organisasi_id', 'org.organisasi_nama')
            .orderBy('org.organisasi_nama', 'asc')) as Record<string, unknown>[];
    }
    let jenisOptions: Record<string, unknown>[] = [];
    if (hasJenis) {
        jenisOptions = (await knex('request as r')
            .join(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'r.jenis_pengadaan_id')
            .where('r.tenant_id', tenantId)
            .distinct('jp.jenis_pengadaan_id', 'jp.jenis_pengadaan_nama')
            .orderBy('jp.jenis_pengadaan_nama', 'asc')) as Record<string, unknown>[];
    }

    return {
        ...listResponse(synced, total, page, limit),
        summary: {
            plan_type: flags.plan_type,
            plan_binding: await loadPlanBinding(knex, tenantId),
            request_form: flags.request_form,
            status_counts: statusCounts,
            total_hps: totalHps,
            tahun_options: tahunOptions,
            unit_options: unitOptions,
            jenis_options: jenisOptions,
        },
    };
}

/** Detail request + anak. */
export async function requestGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const requestId = requireUuid(params.request_id);
    let row = await fetchRequest(knex, tenantId, requestId);
    row = await syncRequestApproval(knex, ctx as unknown as EprocCtx, tenantId, row);

    const detail = (await knex.schema.hasTable('request_detail'))
        ? await knex('request_detail').where({ request_id: requestId }).first()
        : null;
    const dokumen = (await knex.schema.hasTable('request_dokumen'))
        ? await knex('request_dokumen').where({ request_id: requestId }).orderBy('created_at', 'desc')
        : [];
    const tim = (await knex.schema.hasTable('request_tim'))
        ? await knex('request_tim').where({ request_id: requestId }).orderBy('created_at', 'asc')
        : [];
    let vendors: unknown[] = [];
    if (await knex.schema.hasTable('request_vendor')) {
        const hasUrutan = await knex.schema.hasColumn('request_vendor', 'request_vendor_urutan');
        if (await knex.schema.hasTable('vendor')) {
            let q = knex('request_vendor as uv')
                .leftJoin('vendor as v', 'v.vendor_id', 'uv.vendor_id')
                .where({ 'uv.request_id': requestId })
                .select(
                    'uv.*',
                    'v.vendor_nama as master_vendor_nama',
                    'v.vendor_npwp',
                    'v.vendor_status',
                );
            q = hasUrutan
                ? q.orderBy('uv.request_vendor_urutan', 'asc').orderBy('uv.created_at', 'asc')
                : q.orderBy('uv.created_at', 'asc');
            vendors = await q;
        } else {
            let q = knex('request_vendor').where({ request_id: requestId });
            q = hasUrutan
                ? q.orderBy('request_vendor_urutan', 'asc').orderBy('created_at', 'asc')
                : q.orderBy('created_at', 'asc');
            vendors = await q;
        }
    }

    let metode: Record<string, unknown> | null = null;
    if (row.metode_id && (await knex.schema.hasTable(MD_TABLE.metode))) {
        metode =
            ((await knex(MD_TABLE.metode)
                .where({ metode_id: row.metode_id, tenant_id: tenantId })
                .first()) as Record<string, unknown> | undefined) ?? null;
    }

    let planItem: Record<string, unknown> | null = null;
    if (row.plan_item_id && (await knex.schema.hasTable('plan_item'))) {
        if (await knex.schema.hasTable('plan')) {
            planItem =
                ((await knex('plan_item as ri')
                    .leftJoin('plan as r', 'r.plan_id', 'ri.plan_id')
                    .where({ 'ri.plan_item_id': row.plan_item_id, 'ri.tenant_id': tenantId })
                    .select(
                        'ri.*',
                        'r.plan_tipe',
                        'r.plan_tahun',
                        'r.unit_id as plan_unit_id',
                    )
                    .first()) as Record<string, unknown> | undefined) ?? null;
        } else {
            planItem =
                ((await knex('plan_item')
                    .where({ plan_item_id: row.plan_item_id, tenant_id: tenantId })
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
    const lingkup = await loadRequestLingkupTree(knex, requestId);

    // Nama unit pemohon untuk header detail.
    let unitNama: string | null = null;
    if (row.organisasi_id && (await knex.schema.hasTable(STR_TABLE.organisasi))) {
        const org = await knex(STR_TABLE.organisasi)
            .where({ organisasi_id: row.organisasi_id, tenant_id: tenantId })
            .first('organisasi_nama');
        unitNama = org?.organisasi_nama ? String(org.organisasi_nama) : null;
    }

    // Nama pemohon (pembuat request) untuk meta strip detail.
    let pemohonNama: string | null = null;
    const createdBy = String(row.created_by ?? '').trim();
    if (createdBy && (await knex.schema.hasTable('fw_users'))) {
        const user = (await knex('fw_users').where({ user_id: createdBy }).first('nama')) as
            | { nama?: unknown }
            | undefined;
        pemohonNama = user?.nama ? String(user.nama) : null;
    }

    // Riwayat persetujuan + aktivitas (audit request digabung keputusan approver nyata).
    const approval = await loadRequestApprovalTimeline(knex, tenantId, requestId);
    const aktivitasPr = mergeAktivitas(
        await loadRequestAktivitas(knex, tenantId, requestId),
        approvalStepsToAktivitas(approval.steps),
        50,
    ).map((a) => ({ ...a, fase: 'pr' }));
    // Perjalanan berlanjut ke paket (dibentuk → disetujui → diumumkan → tahap saat ini), selaras procurement-paket-view.
    const aktivitas = mergeAktivitas(
        aktivitasPr,
        await loadRequestPaketAktivitas(knex, tenantId, requestId),
        50,
    );
    // Keterkaitan dengan paket pengadaan (alokasi qty di paket_item_source).
    let procReq: Record<string, unknown>[] = [];
    let alokasi = 'belum';
    if (await knex.schema.hasTable('paket_item_source')) {
        procReq = (await knex('paket_item_source as s')
            .join('paket_item as i', 'i.paket_item_id', 's.paket_item_id')
            .join('paket as p', 'p.paket_id', 'i.paket_id')
            .join('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .where({ 'l.request_id': requestId, 'p.tenant_id': tenantId })
            .groupBy('p.paket_id', 'p.paket_kode', 'p.paket_judul', 'p.paket_status')
            .select(
                knex.raw('p.paket_id AS proc_req_id'),
                knex.raw('p.paket_kode AS proc_req_nomor'),
                knex.raw('p.paket_judul AS proc_req_judul'),
                knex.raw('p.paket_status AS proc_req_status'),
            )
            .sum({ qty: 's.qty_alokasi' })) as Record<string, unknown>[];
        const aktif = procReq
            .filter((r) => !PROC_REQ_STATUS_LEPAS_ALOKASI.includes(String(r.proc_req_status)))
            .reduce((a, r) => a + Number(r.qty ?? 0), 0);
        const totalRow = (await knex('request_lingkup_item as li')
            .join('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
            .where('l.request_id', requestId)
            .sum({ t: 'li.request_lingkup_item_qty' })
            .first()) as Record<string, unknown> | undefined;
        alokasi = alokasiStatus(totalRow?.t, aktif);
    }
    return {
        ...row,
        proc_req: procReq,
        alokasi_status: alokasi,
        unit_nama: unitNama,
        pemohon_nama: pemohonNama,
        approval,
        aktivitas,
        detail: detail ?? null,
        lingkup,
        dokumen,
        tim,
        vendors,
        metode,
        plan_item: planItem,
        jenis_pengadaan: jenisPengadaan,
        plan_type: flags.plan_type,
        plan_binding: await loadPlanBinding(knex, tenantId),
        request_form: flags.request_form,
    };
}

/** Tahun kalender dari tanggal pengajuan (fallback tahun berjalan). */
function requestNomorTahun(tanggal: unknown): number {
    const d = tanggal ? new Date(String(tanggal)) : new Date();
    return Number.isFinite(d.getTime()) ? d.getFullYear() : new Date().getFullYear();
}

/** Hitung nomor PR berikutnya dari MAX urut tahun (tanpa lock — hanya preview UI). */
export async function peekRequestNomor(knex: Knex, tenantId: string, tanggal: unknown): Promise<string> {
    const tahun = requestNomorTahun(tanggal);
    const prefix = `PR-${tahun}-`;
    const res = (await knex.raw(
        `SELECT COALESCE(MAX(CAST(substring(request_nomor FROM '[0-9]+$') AS integer)), 0) AS maks
           FROM request
          WHERE tenant_id = ? AND request_nomor LIKE ? AND request_nomor ~ '[0-9]+$'`,
        [tenantId, `${prefix}%`],
    )) as { rows: { maks: number | string }[] };
    return formatRequestKode(tahun, Number(res.rows[0]?.maks ?? 0) + 1);
}

/** Preview nomor untuk form create (indikatif; insert memakai nextRequestNomor + lock). */
export async function requestNomorPreview(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const nomor = await peekRequestNomor(knex, tenantId, params.request_tanggal);
    return { request_nomor: nomor };
}

/** Nomor request berikutnya PR-{tahun}-{urut}: angka akhir tertinggi tahun itu + 1 (dikunci per tenant+tahun). */
async function nextRequestNomor(trx: Knex, tenantId: string, tanggal: unknown): Promise<string> {
    const tahun = requestNomorTahun(tanggal);
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [`request_nomor:${tenantId}:${tahun}`]);
    return peekRequestNomor(trx, tenantId, tanggal);
}

/** Buat request draft (+ detail opsional). */
export async function requestInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const judul = requireText(params.request_judul, REQUEST_MSG.JUDUL_REQUIRED);
    const metodeId = parseOptionalUuid(params.metode_id);
    const hasLingkup = await knex.schema.hasTable('request_lingkup');
    const hps = hasLingkup ? 0 : parseOptionalHps(params.request_hps);
    const unitId = String(params.unit_id ?? '').trim() || null;
    const planItemId = parseOptionalUuid(params.plan_item_id);
    const prinsipId = parseOptionalUuid(params.prinsip_id);
    const anggaranId = parseOptionalUuid(params.anggaran_id);
    assertPrakondisiRefs(flags, prinsipId, anggaranId);
    const deskripsi = String(params.request_deskripsi ?? '').trim() || null;

    if (metodeId && (await knex.schema.hasTable(MD_TABLE.metode))) {
        const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first();
        if (!metode) {
            throw errValidate(REQUEST_MSG.METODE_REQUIRED);
        }
    }

    const requestId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        request_id: requestId,
        tenant_id: tenantId,
        unit_id: unitId,
        metode_id: metodeId,
        plan_item_id: planItemId,
        prinsip_id: prinsipId,
        anggaran_id: anggaranId,
        request_judul: judul,
        request_deskripsi: deskripsi,
        request_hps: hps,
        request_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (await hasSaldoReservedCol(knex)) {
        row.request_saldo_reserved = false;
    }
    await applyHeaderIdentitas(knex, row, params, 'insert');
    await applyOrganisasiAndUnit(knex, tenantId, row, params, 'insert', ctx);

    try {
        await knex.transaction(async (trx) => {
            // Nomor otomatis bila kosong; dihitung di transaksi yang sama agar urutan tidak bentrok.
            if (!row.request_nomor && (await trx.schema.hasColumn('request', 'request_nomor'))) {
                row.request_nomor = await nextRequestNomor(trx, tenantId, row.request_tanggal);
            }
            await trx('request').insert(row);
            const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
            await upsertDetail(trx, {
                tenantId,
                requestId,
                userId: ctx.userId,
                includeMissing: true,
                detail: {
                    request_justifikasi: detailIn.request_justifikasi ?? null,
                    request_penunjukan_ke: detailIn.request_penunjukan_ke ?? null,
                    request_potensi_kenaikan_harga: detailIn.request_potensi_kenaikan_harga ?? null,
                    request_target_pelaksanaan: detailIn.request_target_pelaksanaan ?? null,
                    request_tgl_mulai_pengadaan: detailIn.request_tgl_mulai_pengadaan ?? null,
                    request_tgl_selesai_pengadaan: detailIn.request_tgl_selesai_pengadaan ?? null,
                    request_jangka_waktu: detailIn.request_jangka_waktu ?? null,
                    request_jenis_kontrak: detailIn.request_jenis_kontrak ?? null,
                    request_cara_pembayaran: detailIn.request_cara_pembayaran ?? null,
                    request_tkdn: detailIn.request_tkdn ?? null,
                    request_pic_teknis: detailIn.request_pic_teknis ?? null,
                },
            });
            if (hasLingkup) {
                const rawLingkup = params.lingkup;
                const list = clampLingkupListForJenisKontrak(
                    Array.isArray(rawLingkup) ? rawLingkup : [],
                    detailIn.request_jenis_kontrak,
                );
                await replaceSetLingkup(trx, {
                    tenantId,
                    requestId,
                    userId: ctx.userId,
                    lingkup: list,
                });
                await recalcRequestHps(trx, { tenantId, requestId, userId: ctx.userId });
            }
            if (params.vendors !== undefined || params.request_punya_calon_vendor !== undefined) {
                const punya = params.request_punya_calon_vendor === true || params.request_punya_calon_vendor === 1
                    || params.request_punya_calon_vendor === '1'
                    || String(params.request_punya_calon_vendor).toLowerCase() === 'true';
                if (await trx.schema.hasColumn('request', 'request_punya_calon_vendor')) {
                    await trx('request').where({ request_id: requestId }).update({
                        request_punya_calon_vendor: punya,
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
                }
                const list = punya && Array.isArray(params.vendors) ? params.vendors : [];
                await replaceSetCalonVendors(trx, {
                    tenantId,
                    requestId,
                    userId: ctx.userId,
                    vendors: list,
                });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'request', requestId, 'insert', null, row);

    return {
        result: { ok: true, request_id: requestId },
        message: 'Request berhasil dibuat.',
    };
}

/** Hapus request (draft/dikembalikan/ditolak): lepas saldo, hapus anak lalu header, dalam satu transaksi. */
export async function requestDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const requestId = requireUuid(params.request_id);
    const before = await fetchRequest(knex, tenantId, requestId);
    assertRequestDeletable(before.request_status);

    const hasReservedCol = await hasSaldoReservedCol(knex);
    try {
        await knex.transaction(async (trx) => {
            await releaseSaldoIfNeeded(trx, { tenantId, row: before, userId: ctx.userId, hasReservedCol });
            // Anak terdalam dahulu agar tidak melanggar relasi.
            if (await trx.schema.hasTable('request_lingkup')) {
                if (await trx.schema.hasTable('request_lingkup_item')) {
                    await trx('request_lingkup_item')
                        .whereIn('request_lingkup_id', trx('request_lingkup').where({ request_id: requestId }).select('request_lingkup_id'))
                        .del();
                }
                await trx('request_lingkup').where({ request_id: requestId }).del();
            }
            for (const child of ['request_dokumen', 'request_tim', 'request_vendor', 'request_detail']) {
                if (await trx.schema.hasTable(child)) {
                    await trx(child).where({ request_id: requestId }).del();
                }
            }
            await trx('request').where({ request_id: requestId, tenant_id: tenantId }).del();
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'request', requestId, 'delete', before, null);
    return { result: { ok: true }, message: 'Request berhasil dihapus.' };
}

/** Ubah request draft/dikembalikan. */
export async function requestUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const before = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(before.request_status);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.request_judul !== undefined) {
        patch.request_judul = requireText(params.request_judul, REQUEST_MSG.JUDUL_REQUIRED);
    }
    if (params.request_deskripsi !== undefined) {
        patch.request_deskripsi = String(params.request_deskripsi ?? '').trim() || null;
    }
    const hasLingkup = await knex.schema.hasTable('request_lingkup');
    if (params.request_hps !== undefined && !hasLingkup) {
        patch.request_hps = parseOptionalHps(params.request_hps);
    }
    if (params.metode_id !== undefined) {
        patch.metode_id = parseOptionalUuid(params.metode_id);
        if (patch.metode_id && (await knex.schema.hasTable(MD_TABLE.metode))) {
            const metode = await knex(MD_TABLE.metode)
                .where({ metode_id: patch.metode_id, tenant_id: tenantId })
                .first();
            if (!metode) {
                throw errValidate(REQUEST_MSG.METODE_REQUIRED);
            }
        }
    }
    if (params.unit_id !== undefined) {
        patch.unit_id = String(params.unit_id ?? '').trim() || null;
    }
    if (params.plan_item_id !== undefined) {
        patch.plan_item_id = parseOptionalUuid(params.plan_item_id);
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
            await trx('request').where({ request_id: requestId }).update(patch);
            if (params.detail !== undefined || params.request_justifikasi !== undefined) {
                const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
                await upsertDetail(trx, {
                    tenantId,
                    requestId,
                    userId: ctx.userId,
                    includeMissing: false,
                    detail: detailIn,
                });
            }
            if (hasLingkup && params.lingkup !== undefined) {
                if (!Array.isArray(params.lingkup)) {
                    throw errValidate(REQUEST_MSG.CHECK_FAILED);
                }
                const detailIn = (params.detail as Record<string, unknown> | undefined) ?? params;
                await replaceSetLingkup(trx, {
                    tenantId,
                    requestId,
                    userId: ctx.userId,
                    lingkup: clampLingkupListForJenisKontrak(
                        params.lingkup,
                        detailIn.request_jenis_kontrak,
                    ),
                });
            }
            if (hasLingkup) {
                await recalcRequestHps(trx, { tenantId, requestId, userId: ctx.userId });
            }
            if (params.vendors !== undefined || params.request_punya_calon_vendor !== undefined) {
                const punya = params.request_punya_calon_vendor === true || params.request_punya_calon_vendor === 1
                    || params.request_punya_calon_vendor === '1'
                    || String(params.request_punya_calon_vendor).toLowerCase() === 'true';
                if (await trx.schema.hasColumn('request', 'request_punya_calon_vendor')) {
                    await trx('request').where({ request_id: requestId }).update({
                        request_punya_calon_vendor: punya,
                        updated_by: ctx.userId,
                        updated_at: trx.fn.now(),
                    });
                }
                const list = punya && Array.isArray(params.vendors) ? params.vendors : [];
                await replaceSetCalonVendors(trx, {
                    tenantId,
                    requestId,
                    userId: ctx.userId,
                    vendors: list,
                });
            }
        });
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchRequest(knex, tenantId, requestId);
    await audit(knex, ctx, tenantId, 'request', requestId, 'update', before, after);

    return {
        result: { ok: true, request_id: requestId },
        message: 'Request berhasil diperbarui.',
    };
}

/** Submit: validasi + reserve saldo + startApproval + status pending. */
export async function requestSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const before = await fetchRequest(knex, tenantId, requestId);
    const status = String(before.request_status ?? '') as RequestStatus;
    if (!(USULAN_SUBMITTABLE_STATUS as readonly string[]).includes(status)) {
        throw errValidate(REQUEST_MSG.STATUS_SUBMIT);
    }

    const judul = requireText(before.request_judul, REQUEST_MSG.JUDUL_REQUIRED);
    const metodeId = parseOptionalUuid(before.metode_id);
    const detail = (await knex.schema.hasTable('request_detail'))
        ? await knex('request_detail').where({ request_id: requestId }).first()
        : null;
    let hps: number;
    let lingkupTree: Array<Record<string, unknown> & { items: Record<string, unknown>[] }> = [];
    if (await knex.schema.hasTable('request_lingkup')) {
        lingkupTree = await loadRequestLingkupTree(knex, requestId);
        assertLingkupForSubmit(lingkupTree, {
            jenisKontrak: (detail as { request_jenis_kontrak?: unknown } | null)?.request_jenis_kontrak,
        });
        const flatItems = lingkupTree.flatMap((row) => row.items);
        hps = requireHps(sumLingkupHps(flatItems));
    } else {
        hps = requireHps(before.request_hps);
    }
    const planItemId = parseOptionalUuid(before.plan_item_id);
    const prinsipId = parseOptionalUuid(before.prinsip_id);
    const anggaranId = parseOptionalUuid(before.anggaran_id);
    assertPrakondisiRefs(flags, prinsipId, anggaranId);
    await verifyPrakondisiSigned(knex, tenantId, flags, prinsipId, anggaranId);
    const planBinding = await loadPlanBinding(knex, tenantId);

    let metodeKode = '';
    if (metodeId && (await knex.schema.hasTable(MD_TABLE.metode))) {
        const metode = await knex(MD_TABLE.metode).where({ metode_id: metodeId, tenant_id: tenantId }).first();
        if (!metode) {
            throw errValidate(REQUEST_MSG.METODE_REQUIRED);
        }
        metodeKode = String((metode as { metode_kode?: unknown }).metode_kode ?? '');
    }

    assertJustifikasiIfPenunjukan(
        metodeKode,
        (detail as { request_justifikasi?: unknown } | null)?.request_justifikasi,
    );

    let saldo: number | null = null;
    if (planItemId && (await knex.schema.hasTable('plan_item'))) {
        const item = await knex('plan_item')
            .where({ plan_item_id: planItemId, tenant_id: tenantId })
            .first();
        if (item) {
            saldo = Number((item as { plan_item_saldo?: unknown }).plan_item_saldo);
        }
    }

    const multiRaw = params.plan_item_ids;
    const multipleItemIds = Array.isArray(multiRaw)
        ? multiRaw.map((x) => String(x))
        : typeof multiRaw === 'string' && multiRaw.trim() !== ''
          ? multiRaw.split(',').map((x) => x.trim())
          : [];

    const pagu = validatePaguBinding({
        planType: flags.plan_type,
        planBinding,
        hps,
        planItemId,
        saldo,
        multipleItemIds,
    });
    if (pagu.block) {
        throw errValidate(pagu.warning || REQUEST_MSG.PAGU_EXCEEDED);
    }

    const reservedCol = await hasSaldoReservedCol(knex);
    const dokumen = (await knex.schema.hasTable('request_dokumen'))
        ? await knex('request_dokumen').where({ request_id: requestId })
        : [];
    const tim = (await knex.schema.hasTable('request_tim'))
        ? await knex('request_tim').where({ request_id: requestId })
        : [];
    const vendors = (await knex.schema.hasTable('request_vendor'))
        ? await knex('request_vendor').where({ request_id: requestId })
        : [];

    try {
        await knex.transaction(async (trx) => {
            if (pagu.shouldReserve && planItemId) {
                await reserveSaldo(trx, {
                    tenantId,
                    requestId,
                    planItemId,
                    hps,
                    userId: ctx.userId,
                    hasReservedCol: reservedCol,
                });
            }

            await startApproval(trx, ctx as unknown as EprocCtx, {
                tipeDokumen: REQUEST_TIPE_DOKUMEN,
                dokumenId: requestId,
                // HPS menentukan alur berjenjang yang dipakai (rentang nilai di master alur sistem).
                nilai: hps,
                snapshot: {
                    request: { ...before, request_judul: judul, request_hps: hps },
                    detail,
                    lingkup: lingkupTree,
                    dokumen,
                    tim,
                    vendors,
                },
            });

            const now = trx.fn.now();
            await trx('request').where({ request_id: requestId }).update({
                request_status: 'pending',
                updated_by: ctx.userId,
                updated_at: now,
            });
        });
    } catch (err) {
        mapApprovalMatrixError(err);
    }

    await audit(knex, ctx, tenantId, 'request', requestId, 'submit', before, {
        ...before,
        request_status: 'pending',
    });

    return {
        result: {
            ok: true,
            request_id: requestId,
            request_status: 'pending',
            warning: pagu.warning ?? null,
            saldo_reserved: pagu.shouldReserve,
        },
        message: pagu.warning
            ? `Request diajukan untuk persetujuan. Catatan: ${pagu.warning}`
            : 'Request diajukan untuk persetujuan.',
    };
}

/** Sinkron anggota tim manual (jangan hapus otomatis kecuali clear_otomatis). */
export async function requestTimSync(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request_tim');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const header = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(header.request_status, REQUEST_MSG.STATUS_MUTATE_CHILD);

    const membersRaw = params.members ?? params.tim ?? [];
    if (!Array.isArray(membersRaw)) {
        throw errValidate(REQUEST_MSG.TIM_REQUIRED);
    }
    const clearOtomatis = params.clear_otomatis === true || params.clear_otomatis === 1;

    const members: { user_id: string; request_tim_peran: string }[] = [];
    for (const m of membersRaw) {
        const row = m as Record<string, unknown>;
        const uid = requireText(row.user_id, REQUEST_MSG.TIM_REQUIRED);
        const peran = requireText(row.request_tim_peran ?? row.peran ?? 'anggota', REQUEST_MSG.TIM_REQUIRED);
        members.push({ user_id: uid, request_tim_peran: peran });
    }

    const now = knex.fn.now();
    await knex.transaction(async (trx) => {
        let delQ = trx('request_tim').where({ request_id: requestId, tenant_id: tenantId });
        if (!clearOtomatis) {
            delQ = delQ.andWhere({ request_tim_otomatis: false });
        }
        await delQ.del();

        for (const m of members) {
            const exists = await trx('request_tim')
                .where({ request_id: requestId, user_id: m.user_id })
                .first();
            if (exists) {
                await trx('request_tim')
                    .where({ request_tim_id: (exists as { request_tim_id: string }).request_tim_id })
                    .update({
                        request_tim_peran: m.request_tim_peran,
                        request_tim_otomatis: false,
                        updated_by: ctx.userId,
                        updated_at: now,
                    });
                continue;
            }
            await trx('request_tim').insert({
                request_tim_id: randomUUID(),
                tenant_id: tenantId,
                request_id: requestId,
                user_id: m.user_id,
                request_tim_peran: m.request_tim_peran,
                request_tim_otomatis: false,
                created_by: ctx.userId,
                updated_by: ctx.userId,
                created_at: now,
                updated_at: now,
            });
        }
    });

    const tim = await knex('request_tim').where({ request_id: requestId }).orderBy('created_at', 'asc');
    await audit(knex, ctx, tenantId, 'request_tim', requestId, 'sync', null, tim);

    return {
        result: { ok: true, request_id: requestId, tim },
        message: 'Tim request disinkronkan.',
    };
}

/** Undang vendor aktif. */
export async function requestVendorAdd(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request_vendor');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const vendorId = requireUuid(params.vendor_id);
    const header = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(header.request_status, REQUEST_MSG.STATUS_MUTATE_CHILD);

    if (!(await knex.schema.hasTable('vendor'))) {
        throw errValidate(REQUEST_MSG.VENDOR_NOT_FOUND);
    }
    const vendor = await knex('vendor').where({ vendor_id: vendorId, tenant_id: tenantId }).first();
    if (!vendor) {
        throw errValidate(REQUEST_MSG.VENDOR_NOT_FOUND);
    }
    if (String((vendor as { vendor_status?: unknown }).vendor_status) !== 'active') {
        throw errValidate(REQUEST_MSG.VENDOR_INACTIVE);
    }

    const id = randomUUID();
    const now = knex.fn.now();
    try {
        await knex('request_vendor').insert({
            request_vendor_id: id,
            tenant_id: tenantId,
            request_id: requestId,
            vendor_id: vendorId,
            request_vendor_diundang_pada: now,
            created_by: ctx.userId,
            updated_by: ctx.userId,
            created_at: now,
            updated_at: now,
        });
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'request_vendor', id, 'add', null, { request_id: requestId, vendor_id: vendorId });

    return {
        result: { ok: true, request_vendor_id: id, vendor_id: vendorId },
        message: 'Penyedia diundang ke request.',
    };
}

/** Hapus undangan vendor. */
export async function requestVendorRemove(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request_vendor');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const header = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(header.request_status, REQUEST_MSG.STATUS_MUTATE_CHILD);

    const uvId = parseOptionalUuid(params.request_vendor_id);
    const vendorId = parseOptionalUuid(params.vendor_id);
    if (!uvId && !vendorId) {
        throw errValidate(REQUEST_MSG.REQUIRED_FIELD);
    }

    let q = knex('request_vendor').where({ request_id: requestId, tenant_id: tenantId });
    if (uvId) {
        q = q.andWhere({ request_vendor_id: uvId });
    } else if (vendorId) {
        q = q.andWhere({ vendor_id: vendorId });
    }
    const before = await q.clone().first();
    if (!before) {
        throw errValidate(REQUEST_MSG.NOT_FOUND);
    }
    await q.del();
    await audit(
        knex,
        ctx,
        tenantId,
        'request_vendor',
        String((before as { request_vendor_id: string }).request_vendor_id),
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
export async function requestDokumenList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request_dokumen');
    const tenantId = tenantOf(ctx);
    const requestId = requireUuid(params.request_id);
    await fetchRequest(knex, tenantId, requestId);
    const rows = await knex('request_dokumen')
        .where({ request_id: requestId, tenant_id: tenantId })
        .orderBy('created_at', 'desc');
    return rows;
}

/** Tambah lampiran (URL/meta — unggah file di luar scope). */
export async function requestDokumenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request_dokumen');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const header = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(header.request_status, REQUEST_MSG.STATUS_MUTATE_CHILD);

    const jenis = requireText(params.request_dokumen_jenis, REQUEST_MSG.DOKUMEN_REQUIRED);
    const url = requireText(params.request_dokumen_url, REQUEST_MSG.DOKUMEN_REQUIRED);
    const nama = String(params.request_dokumen_nama ?? '').trim() || null;
    const nomor = String(params.request_dokumen_nomor ?? '').trim() || null;
    const tanggal = parseOptionalDate(params.request_dokumen_tanggal);
    const publik = params.request_dokumen_publik === true || params.request_dokumen_publik === 1 || params.request_dokumen_publik === '1';

    const id = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        request_dokumen_id: id,
        tenant_id: tenantId,
        request_id: requestId,
        request_dokumen_jenis: jenis,
        request_dokumen_url: url,
        request_dokumen_nama: nama,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (await knex.schema.hasColumn('request_dokumen', 'request_dokumen_nomor')) {
        row.request_dokumen_nomor = nomor;
    }
    if (await knex.schema.hasColumn('request_dokumen', 'request_dokumen_tanggal')) {
        row.request_dokumen_tanggal = tanggal;
    }
    if (await knex.schema.hasColumn('request_dokumen', 'request_dokumen_publik')) {
        row.request_dokumen_publik = publik;
    }
    await knex('request_dokumen').insert(row);
    await audit(knex, ctx, tenantId, 'request_dokumen', id, 'insert', null, row);

    return {
        result: { ok: true, request_dokumen_id: id },
        message: 'Dokumen pendukung ditambahkan.',
    };
}

/** Unggah berkas dokumen PR (simpan ke storage publik). */
export async function requestFileUpload(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const header = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(header.request_status, REQUEST_MSG.STATUS_MUTATE_CHILD);

    const info = validateRequestUpload(params.file_name, params.file);
    const url = await saveRequestFile(requestId, info.ext, params.file as Buffer);
    return {
        result: { ok: true, url, nama: String(params.file_name ?? ''), ukuran: (params.file as Buffer).length },
        message: 'Berkas diunggah.',
    };
}

/** Hapus lampiran. */
export async function requestDokumenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'request_dokumen');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertStandaloneRequestForm(flags);

    const requestId = requireUuid(params.request_id);
    const header = await fetchRequest(knex, tenantId, requestId);
    assertEditableStatus(header.request_status, REQUEST_MSG.STATUS_MUTATE_CHILD);

    const dokumenId = requireUuid(params.request_dokumen_id);
    const before = await knex('request_dokumen')
        .where({ request_dokumen_id: dokumenId, request_id: requestId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(REQUEST_MSG.NOT_FOUND);
    }
    await knex('request_dokumen').where({ request_dokumen_id: dokumenId }).del();
    await audit(knex, ctx, tenantId, 'request_dokumen', dokumenId, 'delete', before, null);

    return {
        result: { ok: true },
        message: 'Lampiran dihapus.',
    };
}

/** Picklist metode aktif tenant. */
export async function requestMetodePicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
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
export async function requestJenisPengadaanPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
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
export async function requestJenisKontrakPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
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
export async function requestVendorPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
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

/** Picklist item plan berstatus disetujui untuk ikatan pagu. */
export async function requestPlanItemPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('plan_item'))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const keyword = String(params.keyword ?? '').trim();
    const hasItemStatus = await knex.schema.hasColumn('plan_item', 'plan_item_status');
    const hasKode = await knex.schema.hasColumn('plan_item', 'plan_item_kode');

    // Paket yang sudah diputus di approval tapi belum dibuka di RUP tetap diselaraskan dulu.
    if (hasItemStatus) {
        const pending = (await knex('plan_item as ri')
            .join('plan as r', 'r.plan_id', 'ri.plan_id')
            .where({ 'ri.tenant_id': tenantId, 'ri.plan_item_status': PLAN_ITEM_STATUS_MENUNGGU })
            .select('ri.plan_item_id', 'ri.plan_item_status')
            .limit(200)) as Record<string, unknown>[];
        for (const row of pending) {
            await syncPlanItemApproval(knex, ctx as unknown as EprocCtx, tenantId, row);
        }
    }

    let q = knex('plan_item as ri')
        .join('plan as r', 'r.plan_id', 'ri.plan_id')
        .where({ 'ri.tenant_id': tenantId });
    if (hasItemStatus) {
        q = q.andWhere({ 'ri.plan_item_status': PLAN_ITEM_STATUS_SIAP });
    } else {
        q = q.andWhere({ 'r.plan_status': 'aktif' });
    }
    if (flags.plan_type !== 'none') {
        q = q.andWhere({ 'r.plan_tipe': flags.plan_type });
    }
    q = applyKeywordIlike(q, keyword, ['ri.plan_item_nama', 'ri.plan_item_unit', 'r.unit_id']);
    const selectCols: string[] = [
        'ri.plan_item_id',
        'ri.plan_item_nama',
        'ri.plan_item_pagu',
        'ri.plan_item_saldo',
        'r.plan_tahun',
        'r.unit_id',
        'r.plan_tipe',
    ];
    if (hasKode) {
        selectCols.push('ri.plan_item_kode');
    }
    const rupCols = [
        'plan_item_unit',
        'jenis_pengadaan_id',
        'metode_id',
        'plan_item_lokasi',
        'plan_item_uraian',
        'plan_item_sumber_anggaran',
        'plan_item_kode_anggaran',
        'plan_item_jenis_kontrak',
        'plan_item_pic',
        'plan_item_tgl_mulai_pelaksanaan',
        'plan_item_tgl_selesai',
    ];
    if (await knex.schema.hasColumn('plan_item', 'plan_item_lokasi')) {
        for (const col of rupCols) {
            selectCols.push(`ri.${col}`);
        }
    }
    const rows = await q.clone().orderBy('ri.plan_item_nama', 'asc').limit(100).select(selectCols);
    return rows;
}

/** Picklist master item aktif untuk rincian PR. */
export async function requestItemPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    return listMdItemPicklist(knex, tenantId, params);
}
