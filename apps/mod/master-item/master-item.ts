import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import { listMdItemPicklist } from '../_shared/eprocMdItemService.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    domainTableExists,
    MASTER_DATA_MSG,
    MD_TABLE,
    mdKnexTable,
    parseOptionalUuid,
    requireText,
    requireUuid,
} from '../_shared/eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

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
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel domain ada (termasuk schema `DB_PG_SCHEMA` / to_regclass). */
async function assertTable(knex: Knex, table: string): Promise<void> {
    if (!(await domainTableExists(knex, table))) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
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

/** Ubah error unik/FK/CHECK Postgres menjadi pesan pengguna (422). */
function reraiseDb(err: unknown): never {
    if (isPgUniqueViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.DUPLICATE);
    }
    if (isPgForeignKeyViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
    }
    if (isPgCheckViolation(err)) {
        throw errValidate(MASTER_DATA_MSG.CHECK_FAILED);
    }
    throw err;
}

/** Baris pertama hasil returning Knex. */
function firstReturning(rows: unknown): Record<string, unknown> {
    const list = Array.isArray(rows) ? rows : [];
    const row = list[0] as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row;
}

/** Keyword dari payload list. */
function keywordOf(params: Record<string, unknown>): string {
    return String(params.keyword ?? '').trim();
}

/** Flag aktif 0/1. */
function parseFlag01(raw: unknown): number {
    if (raw === true || raw === 1 || raw === '1') return 1;
    return 0;
}

/** Normalisasi kode item. */
function normalizeKode(raw: unknown): string {
    return String(raw ?? '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/-+/g, '_');
}

/** Parse harga non-negatif. */
function parseHarga(raw: unknown): number {
    const n = Number(raw ?? 0);
    if (!Number.isFinite(n) || n < 0) {
        throw errValidate('Harga satuan tidak valid.');
    }
    return Math.round(n * 100) / 100;
}

/** Ambil satu baris tenant-scoped. */
async function getTenantRow(knex: Knex, id: string, tenantId: string): Promise<Record<string, unknown>> {
    await assertTable(knex, MD_TABLE.item);
    const row = await mdKnexTable(knex, MD_TABLE.item).where({ item_id: id, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Pastikan jenis pengadaan milik tenant (bila diisi). */
async function assertJenisPengadaan(knex: Knex, tenantId: string, jenisId: string | null): Promise<void> {
    if (!jenisId) {
        return;
    }
    if (!(await domainTableExists(knex, MD_TABLE.jenisPengadaan))) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
    const row = await mdKnexTable(knex, MD_TABLE.jenisPengadaan)
        .where({ jenis_pengadaan_id: jenisId, tenant_id: tenantId })
        .first('jenis_pengadaan_id');
    if (!row) {
        throw errValidate('Jenis pengadaan tidak ditemukan.');
    }
}

/** Payload insert/update. */
function parsePayload(params: Record<string, unknown>) {
    const kode = normalizeKode(params.item_kode);
    if (!kode) {
        throw errValidate('Kode item wajib diisi.');
    }
    const nama = requireText(params.item_nama, 'Nama item wajib diisi.');
    const satuan = requireText(params.item_satuan, 'Satuan wajib diisi.');
    const spesifikasi = String(params.item_spesifikasi ?? '').trim() || null;
    const jenisPengadaanId = parseOptionalUuid(params.jenis_pengadaan_id);
    if (!jenisPengadaanId) {
        throw errValidate('Jenis pengadaan wajib dipilih.');
    }
    return {
        item_kode: kode,
        item_nama: nama,
        item_spesifikasi: spesifikasi,
        item_satuan: satuan,
        item_harga_satuan: parseHarga(params.item_harga_satuan),
        item_aktif: parseFlag01(params.item_aktif ?? 1),
        jenis_pengadaan_id: jenisPengadaanId,
    };
}

/** Daftar master item (paginasi) — pola master-jenis-kontrak: list kosong bila tabel belum ada. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const table = MD_TABLE.item;
    if (!(await domainTableExists(knex, table))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const hasJenis = await domainTableExists(knex, MD_TABLE.jenisPengadaan);
    let q = mdKnexTable(knex, table).where({ [`${table}.tenant_id`]: tenantId });
    if (hasJenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, function joinJenis() {
            this.on('jp.jenis_pengadaan_id', '=', `${table}.jenis_pengadaan_id`).andOn(
                'jp.tenant_id',
                '=',
                `${table}.tenant_id`,
            );
        });
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        const cols = [`${table}.item_kode`, `${table}.item_nama`, `${table}.item_satuan`];
        if (hasJenis) cols.push('jp.jenis_pengadaan_nama');
        applyKeywordIlike(q, kw, cols);
    }
    const jenisFilter = parseOptionalUuid(params.jenis_pengadaan_id);
    if (jenisFilter) {
        q.andWhere({ [`${table}.jenis_pengadaan_id`]: jenisFilter });
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: `${table}.item_id` }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select(
            `${table}.item_id`,
            `${table}.item_kode`,
            `${table}.item_nama`,
            `${table}.item_spesifikasi`,
            `${table}.item_satuan`,
            `${table}.item_harga_satuan`,
            `${table}.item_aktif`,
            `${table}.jenis_pengadaan_id`,
            hasJenis ? 'jp.jenis_pengadaan_nama' : knex.raw('NULL::text AS jenis_pengadaan_nama'),
            `${table}.created_at`,
            `${table}.updated_at`,
        )
        .orderBy(`${table}.item_nama`, 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Picklist item aktif. */
async function dataPicklist(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    return listMdItemPicklist(knex, tenantId, params);
}

/** Picklist jenis pengadaan tenant (form item). */
async function picklistJenisPengadaan(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await domainTableExists(knex, MD_TABLE.jenisPengadaan))) {
        return [];
    }
    const kw = keywordOf(params);
    const q = mdKnexTable(knex, MD_TABLE.jenisPengadaan)
        .where({ tenant_id: tenantId })
        .select('jenis_pengadaan_id', 'jenis_pengadaan_nama')
        .orderBy('jenis_pengadaan_nama', 'asc')
        .limit(100);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['jenis_pengadaan_nama']);
    }
    return q;
}

/** Tambah master item. */
async function dataInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.item);
    const tenantId = tenantOf(ctx);
    const payload = parsePayload(params);
    await assertJenisPengadaan(knex, tenantId, payload.jenis_pengadaan_id);
    const row = {
        tenant_id: tenantId,
        ...payload,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await mdKnexTable(knex, MD_TABLE.item).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'md_item', String(inserted.item_id), 'insert', null, inserted);
        return { result: { ok: true, item_id: inserted.item_id }, message: 'Item disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah master item. */
async function dataUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.item_id, 'Item belum dipilih.');
    const before = await getTenantRow(knex, id, tenantId);
    const payload = parsePayload(params);
    await assertJenisPengadaan(knex, tenantId, payload.jenis_pengadaan_id);
    const patch = {
        ...payload,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await mdKnexTable(knex, MD_TABLE.item).where({ item_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'md_item', id, 'update', before, after);
        return { result: { ok: true, item_id: id }, message: 'Item diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus bila belum direferensikan baris transaksi. */
async function dataDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.item_id, 'Item belum dipilih.');
    const before = await getTenantRow(knex, id, tenantId);

    if (await knex.schema.hasTable('request_lingkup_item')) {
        const col = await knex.schema.hasColumn('request_lingkup_item', 'item_id');
        if (col) {
            const n = await knex('request_lingkup_item').where({ item_id: id, tenant_id: tenantId }).count({ c: '*' }).first();
            if (countNum(n as Record<string, unknown> | undefined) > 0) {
                throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
            }
        }
    }
    if (await knex.schema.hasTable('proc_req_item')) {
        const col = await knex.schema.hasColumn('proc_req_item', 'item_id');
        if (col) {
            const n = await knex('proc_req_item').where({ item_id: id, tenant_id: tenantId }).count({ c: '*' }).first();
            if (countNum(n as Record<string, unknown> | undefined) > 0) {
                throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
            }
        }
    }

    await mdKnexTable(knex, MD_TABLE.item).where({ item_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'md_item', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Item dihapus.' };
}

/** Modul master item. */
const masterItemModule = {
    module_id: 'master-item' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'data.insert':
                return dataInsert(knex, ctx, params);
            case 'data.update':
                return dataUpdate(knex, ctx, params);
            case 'data.delete':
                return dataDelete(knex, ctx, params);
            case 'data.picklist':
                return dataPicklist(knex, ctx, params);
            case 'picklist.jenis_pengadaan':
                return picklistJenisPengadaan(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterItemModule;
