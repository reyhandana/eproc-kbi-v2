import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { loadFlags } from '../_shared/eprocFlags.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    assertImportStub,
    assertItemCanDelete,
    assertItemCanSubmit,
    assertItemEditable,
    assertKirimComplete,
    assertPaguUnlocked,
    assertPlanMutateAllowed,
    assertRencanaTipeMatchesFlag,
    RENCANA_MSG,
    isPgCheckViolation,
    loadPlanBinding,
    parseOptionalDate,
    parseOptionalKategori,
    parseOptionalText,
    parseOptionalUuid,
    parseOptionalVolume,
    RENCANA_EDITABLE_STATUS,
    requirePagu,
    requireTahun,
    requireText,
    requireUuid,
    type RencanaStatus,
} from './helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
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
        throw errValidate(RENCANA_MSG.TENANT);
    }
}

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(RENCANA_MSG.NOT_AVAILABLE);
    }
}

/** Kolom form paket harus sudah dimigrasi. */
async function assertPaketSchema(knex: Knex): Promise<void> {
    await assertTable(knex, 'rencana');
    await assertTable(knex, 'rencana_item');
    if (!(await knex.schema.hasColumn('rencana_item', 'rencana_item_status'))) {
        throw errValidate(RENCANA_MSG.NOT_AVAILABLE);
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ubah error CHECK/FK Postgres menjadi pesan pengguna. */
function reraiseDb(err: unknown): never {
    const code = (err as { code?: string })?.code;
    if (isPgCheckViolation(err) || code === '23503') {
        throw errValidate(RENCANA_MSG.CHECK_FAILED);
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

/** Ambil header rencana milik tenant atau 422. */
async function fetchRencana(
    knex: Knex,
    tenantId: string,
    rencanaId: string,
): Promise<Record<string, unknown>> {
    const row = await knex('rencana').where({ rencana_id: rencanaId, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(RENCANA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Flag join master (dicek dulu — jangan await QueryBuilder Knex). */
type PaketJoinFlags = { hasJenis: boolean; hasMetode: boolean };

/** Cek tabel master untuk label jenis/metode. */
async function paketJoinFlags(knex: Knex): Promise<PaketJoinFlags> {
    return {
        hasJenis: await knex.schema.hasTable(MD_TABLE.jenisPengadaan),
        hasMetode: await knex.schema.hasTable(MD_TABLE.metode),
    };
}

/** Ambil satu paket (item + tahun) atau 422. */
async function fetchPaket(
    knex: Knex,
    tenantId: string,
    itemId: string,
): Promise<Record<string, unknown>> {
    const join = await paketJoinFlags(knex);
    const row = await paketSelect(knex, tenantId, join)
        .where({ 'ri.rencana_item_id': itemId, 'ri.tenant_id': tenantId })
        .first();
    if (!row) {
        throw errValidate(RENCANA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Query daftar/detail paket — sinkron; jangan di-await sebelum filter selesai. */
function paketSelect(knex: Knex, tenantId: string, join: PaketJoinFlags): Knex.QueryBuilder {
    let q: Knex.QueryBuilder = knex('rencana_item as ri')
        .join('rencana as r', 'r.rencana_id', 'ri.rencana_id')
        .where({ 'ri.tenant_id': tenantId });
    const cols: string[] = ['ri.*', 'r.rencana_tahun', 'r.rencana_tipe'];
    if (join.hasJenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'ri.jenis_pengadaan_id');
        cols.push('jp.jenis_pengadaan_nama');
    }
    if (join.hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'ri.metode_id');
        cols.push('m.metode_nama');
    }
    return q.select(cols);
}

/** Pastikan status header lama boleh diedit (action item_* kompatibilitas). */
function assertEditableStatus(status: unknown, message: string = RENCANA_MSG.STATUS_EDIT): void {
    const s = String(status ?? '') as RencanaStatus;
    if (!(RENCANA_EDITABLE_STATUS as readonly string[]).includes(s)) {
        throw errValidate(message);
    }
}

/** Cari atau buat header per tenant + tahun + tipe flag. */
async function ensureHeader(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    planType: string,
    tahun: number,
): Promise<Record<string, unknown>> {
    const existing = await knex('rencana')
        .where({ tenant_id: tenantId, rencana_tahun: tahun, rencana_tipe: planType })
        .orderBy('created_at', 'asc')
        .first();
    if (existing) {
        return existing as Record<string, unknown>;
    }

    const rencanaId = randomUUID();
    const now = knex.fn.now();
    const row = {
        rencana_id: rencanaId,
        tenant_id: tenantId,
        rencana_tipe: planType,
        rencana_tahun: tahun,
        unit_id: null,
        rencana_status: 'aktif',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    try {
        await knex('rencana').insert(row);
    } catch (err) {
        reraiseDb(err);
    }
    return row;
}

/** Isi field form opsional dari payload. */
function applyFormFields(
    patch: Record<string, unknown>,
    params: Record<string, unknown>,
    keys: string[],
): void {
    for (const key of keys) {
        if (params[key] === undefined) {
            continue;
        }
        if (key === 'jenis_pengadaan_id' || key === 'metode_id') {
            patch[key] = parseOptionalUuid(params[key]);
            continue;
        }
        if (key === 'rencana_item_volume') {
            patch[key] = parseOptionalVolume(params[key]);
            continue;
        }
        if (key.startsWith('rencana_item_tgl_')) {
            patch[key] = parseOptionalDate(params[key]);
            continue;
        }
        patch[key] = parseOptionalText(params[key]);
    }
}

/** Nama kolom form selain nama/pagu/status. */
const FORM_OPTIONAL_KEYS = [
    'rencana_item_unit',
    'jenis_pengadaan_id',
    'rencana_item_lokasi',
    'rencana_item_uraian',
    'rencana_item_latar_belakang',
    'rencana_item_tujuan',
    'rencana_item_ruang_lingkup',
    'rencana_item_volume',
    'rencana_item_satuan',
    'rencana_item_sumber_anggaran',
    'rencana_item_kode_anggaran',
    'metode_id',
    'rencana_item_jenis_kontrak',
    'rencana_item_tgl_mulai_pengadaan',
    'rencana_item_tgl_target_kontrak',
    'rencana_item_tgl_mulai_pelaksanaan',
    'rencana_item_tgl_selesai',
    'rencana_item_pic',
    'rencana_item_unit_kerja',
    'rencana_item_catatan',
];

/** Ringkasan buka modul + meta plan. */
async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const planBinding = await loadPlanBinding(knex, tenantId);

    let total = 0;
    if (await knex.schema.hasTable('rencana_item')) {
        const countRow = await knex('rencana_item').where({ tenant_id: tenantId }).count({ c: '*' }).first();
        total = countNum(countRow as Record<string, unknown> | undefined);
    }

    return {
        plan_type: flags.plan_type,
        plan_binding: planBinding,
        total_rencana: total,
        plan_enabled: flags.plan_type !== 'none',
    };
}

/** Daftar paket paginasi (filter tahun). */
async function rencanaList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahunRaw = params.rencana_tahun ?? params.tahun;

    const join = await paketJoinFlags(knex);
    let q = paketSelect(knex, tenantId, join);
    if (tahunRaw !== undefined && tahunRaw !== null && String(tahunRaw).trim() !== '') {
        q = q.andWhere({ 'r.rencana_tahun': requireTahun(tahunRaw) });
    }
    if (flags.plan_type !== 'none') {
        q = q.andWhere({ 'r.rencana_tipe': flags.plan_type });
    }
    q = applyKeywordIlike(q, keyword, ['ri.rencana_item_nama', 'ri.rencana_item_unit']);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = (await q
        .clone()
        .orderBy('r.rencana_tahun', 'desc')
        .orderBy('ri.updated_at', 'desc')
        .limit(limit)
        .offset(offset)) as Record<string, unknown>[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            plan_type: flags.plan_type,
            plan_binding: await loadPlanBinding(knex, tenantId),
        },
    };
}

/** Detail satu paket. */
async function rencanaGet(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const tenantId = tenantOf(ctx);
    const itemId = requireUuid(params.rencana_item_id);
    const row = await fetchPaket(knex, tenantId, itemId);
    const flags = await loadFlags(knex, tenantId);
    return {
        ...row,
        plan_type: flags.plan_type,
        plan_binding: await loadPlanBinding(knex, tenantId),
    };
}

/** Buat paket draf; header tahun otomatis. */
async function rencanaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);
    assertRencanaTipeMatchesFlag(flags, flags.plan_type);

    const tahun = requireTahun(params.rencana_tahun ?? params.tahun);
    const nama = requireText(params.rencana_item_nama);
    const pagu = requirePagu(params.rencana_item_pagu);
    const header = await ensureHeader(knex, ctx, tenantId, flags.plan_type, tahun);

    const itemId = randomUUID();
    const now = knex.fn.now();
    const row: Record<string, unknown> = {
        rencana_item_id: itemId,
        rencana_id: header.rencana_id,
        tenant_id: tenantId,
        rencana_item_nama: nama,
        rencana_item_pagu: pagu,
        rencana_item_saldo: pagu,
        rencana_item_status: 'draft',
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    applyFormFields(row, params, FORM_OPTIONAL_KEYS);

    try {
        await knex('rencana_item').insert(row);
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'insert', null, row);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Paket rencana berhasil dibuat.',
    };
}

/** Ubah paket (bukan final). */
async function rencanaUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await fetchPaket(knex, tenantId, itemId);
    assertItemEditable(before.rencana_item_status);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };

    if (params.rencana_item_nama !== undefined) {
        patch.rencana_item_nama = requireText(params.rencana_item_nama);
    }
    if (params.rencana_item_pagu !== undefined) {
        const pagu = requirePagu(params.rencana_item_pagu);
        if (pagu !== Number(before.rencana_item_pagu)) {
            assertPaguUnlocked(before.rencana_item_pagu, before.rencana_item_saldo);
            patch.rencana_item_pagu = pagu;
            patch.rencana_item_saldo = pagu;
        }
    }
    applyFormFields(patch, params, FORM_OPTIONAL_KEYS);

    try {
        await knex('rencana_item').where({ rencana_item_id: itemId, tenant_id: tenantId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await fetchPaket(knex, tenantId, itemId);
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'update', before, after);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Paket rencana berhasil diperbarui.',
    };
}

/** Kirim draf → dikirim (tanpa approval). */
async function rencanaSubmit(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await fetchPaket(knex, tenantId, itemId);
    assertItemCanSubmit(before.rencana_item_status);
    assertKirimComplete(before);

    const now = knex.fn.now();
    await knex('rencana_item').where({ rencana_item_id: itemId, tenant_id: tenantId }).update({
        rencana_item_status: 'dikirim',
        updated_by: ctx.userId,
        updated_at: now,
    });

    const after = await fetchPaket(knex, tenantId, itemId);
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'submit', before, after);

    return {
        result: { ok: true, rencana_item_id: itemId, rencana_item_status: 'dikirim' },
        message: 'Paket rencana dikirim.',
    };
}

/** Hapus paket draf. */
async function rencanaDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertPaketSchema(knex);
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await fetchPaket(knex, tenantId, itemId);
    assertItemCanDelete(before.rencana_item_status);

    await knex('rencana_item').where({ rencana_item_id: itemId, tenant_id: tenantId }).del();
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'delete', before, null);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Paket rencana dihapus.',
    };
}

/** Picklist jenis pengadaan tenant. */
async function rencanaJenisPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.jenisPengadaan;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ tenant_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['jenis_pengadaan_nama']);
    return q.clone().orderBy('jenis_pengadaan_nama', 'asc').limit(100).select('jenis_pengadaan_id', 'jenis_pengadaan_nama');
}

/** Picklist metode pengadaan tenant. */
async function rencanaMetodePicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.metode;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ tenant_id: tenantId });
    if (await knex.schema.hasColumn(table, 'metode_aktif')) {
        q = q.andWhere({ metode_aktif: true });
    }
    q = applyKeywordIlike(q, keyword, ['metode_nama', 'metode_kode']);
    return q.clone().orderBy('metode_nama', 'asc').limit(100).select('metode_id', 'metode_kode', 'metode_nama');
}

/** Picklist jenis kontrak tenant (kode + flag). */
async function rencanaJenisKontrakPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const table = MD_TABLE.jenisKontrak;
    if (!(await knex.schema.hasTable(table))) {
        return [];
    }
    const tenantId = tenantOf(ctx);
    const keyword = String(params.keyword ?? '').trim();
    let q = knex(table).where({ tenant_id: tenantId });
    q = applyKeywordIlike(q, keyword, ['jenis_kontrak_kode', 'jenis_kontrak']);
    return q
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
}

/** Daftar item satu header (kompatibilitas). */
async function rencanaItemList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const rencanaId = requireUuid(params.rencana_id);
    await fetchRencana(knex, tenantId, rencanaId);

    const rows = await knex('rencana_item')
        .where({ rencana_id: rencanaId, tenant_id: tenantId })
        .orderBy('created_at', 'asc')
        .select('*');

    return rows;
}

/** Tambah item pada header lama (kompatibilitas). */
async function rencanaItemInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const rencanaId = requireUuid(params.rencana_id);
    const header = await fetchRencana(knex, tenantId, rencanaId);
    assertEditableStatus(header.rencana_status, RENCANA_MSG.STATUS_ITEM);

    const nama = requireText(params.rencana_item_nama);
    const pagu = requirePagu(params.rencana_item_pagu);
    const kategori = parseOptionalKategori(params.rencana_item_kategori);
    const itemId = randomUUID();
    const now = knex.fn.now();

    const row: Record<string, unknown> = {
        rencana_item_id: itemId,
        rencana_id: rencanaId,
        tenant_id: tenantId,
        rencana_item_nama: nama,
        rencana_item_pagu: pagu,
        rencana_item_saldo: pagu,
        rencana_item_kategori: kategori,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: now,
        updated_at: now,
    };
    if (await knex.schema.hasColumn('rencana_item', 'rencana_item_status')) {
        row.rencana_item_status = 'draft';
    }

    try {
        await knex('rencana_item').insert(row);
    } catch (err) {
        reraiseDb(err);
    }

    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'insert', null, row);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Item rencana ditambahkan.',
    };
}

/** Ubah item header lama (kompatibilitas). */
async function rencanaItemUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await knex('rencana_item')
        .where({ rencana_item_id: itemId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(RENCANA_MSG.NOT_FOUND);
    }
    const header = await fetchRencana(knex, tenantId, String((before as { rencana_id: string }).rencana_id));
    assertEditableStatus(header.rencana_status, RENCANA_MSG.STATUS_ITEM);

    const patch: Record<string, unknown> = {
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (params.rencana_item_nama !== undefined) {
        patch.rencana_item_nama = requireText(params.rencana_item_nama);
    }
    if (params.rencana_item_pagu !== undefined) {
        const pagu = requirePagu(params.rencana_item_pagu);
        patch.rencana_item_pagu = pagu;
        patch.rencana_item_saldo = pagu;
    }
    if (params.rencana_item_kategori !== undefined) {
        patch.rencana_item_kategori = parseOptionalKategori(params.rencana_item_kategori);
    }

    try {
        await knex('rencana_item').where({ rencana_item_id: itemId }).update(patch);
    } catch (err) {
        reraiseDb(err);
    }

    const after = await knex('rencana_item').where({ rencana_item_id: itemId }).first();
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'update', before, after);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Item rencana diperbarui.',
    };
}

/** Hapus item header lama (kompatibilitas). */
async function rencanaItemDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, 'rencana_item');
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(knex, tenantId);
    assertPlanMutateAllowed(flags);

    const itemId = requireUuid(params.rencana_item_id);
    const before = await knex('rencana_item')
        .where({ rencana_item_id: itemId, tenant_id: tenantId })
        .first();
    if (!before) {
        throw errValidate(RENCANA_MSG.NOT_FOUND);
    }
    const header = await fetchRencana(knex, tenantId, String((before as { rencana_id: string }).rencana_id));
    assertEditableStatus(header.rencana_status, RENCANA_MSG.STATUS_ITEM);

    await knex('rencana_item').where({ rencana_item_id: itemId }).del();
    await audit(knex, ctx, tenantId, 'rencana_item', itemId, 'delete', before, null);

    return {
        result: { ok: true, rencana_item_id: itemId },
        message: 'Item rencana dihapus.',
    };
}

/** Stub impor E-RKAP. */
async function rencanaImport(_knex: Knex, ctx: Ctx, _params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const flags = await loadFlags(_knex, tenantId);
    assertPlanMutateAllowed(flags);
    assertImportStub();
}

/** Handler modul rencana. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'data_list':
            return dataList(knex, ctx);
        case 'rencana_list':
            return rencanaList(knex, ctx, params);
        case 'rencana_get':
            return rencanaGet(knex, ctx, params);
        case 'rencana_insert':
            return rencanaInsert(knex, ctx, params);
        case 'rencana_update':
            return rencanaUpdate(knex, ctx, params);
        case 'rencana_submit':
            return rencanaSubmit(knex, ctx, params);
        case 'rencana_delete':
            return rencanaDelete(knex, ctx, params);
        case 'rencana_jenis_picklist':
            return rencanaJenisPicklist(knex, ctx, params);
        case 'rencana_metode_picklist':
            return rencanaMetodePicklist(knex, ctx, params);
        case 'rencana_jenis_kontrak_picklist':
            return rencanaJenisKontrakPicklist(knex, ctx, params);
        case 'rencana_item_list':
            return rencanaItemList(knex, ctx, params);
        case 'rencana_item_insert':
            return rencanaItemInsert(knex, ctx, params);
        case 'rencana_item_update':
            return rencanaItemUpdate(knex, ctx, params);
        case 'rencana_item_delete':
            return rencanaItemDelete(knex, ctx, params);
        case 'rencana_import':
            return rencanaImport(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
