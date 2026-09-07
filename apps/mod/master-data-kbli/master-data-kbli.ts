import type { Knex } from 'knex';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    parseOptionalUuid,
    requireText,
    requireUuid,
} from '../_shared/eprocMdHelpers.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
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

/** Pastikan tabel domain ada. */
async function assertTable(knex: Knex, table: string): Promise<void> {
    const has = await knex.schema.hasTable(table);
    if (!has) {
        throw errValidate(MASTER_DATA_MSG.NOT_AVAILABLE);
    }
}

/** Hitung baris dengan where; 0 bila tabel belum ada. */
async function countIfTable(
    knex: Knex,
    table: string,
    where: Record<string, unknown>,
): Promise<number> {
    if (!(await knex.schema.hasTable(table))) {
        return 0;
    }
    const row = await knex(table).where(where).count({ c: '*' }).first();
    return countNum(row as Record<string, unknown> | undefined);
}

/** Tolak hapus bila masih ada rujukan. */
async function assertNotReferenced(
    knex: Knex,
    checks: Array<{ table: string; where: Record<string, unknown> }>,
): Promise<void> {
    for (const check of checks) {
        const n = await countIfTable(knex, check.table, check.where);
        if (n > 0) {
            throw errValidate(MASTER_DATA_MSG.STILL_REFERENCED);
        }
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

/** Ambil satu baris tenant-scoped. */
async function getTenantRow(
    knex: Knex,
    table: string,
    pk: string,
    id: string,
    tenantId: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, table);
    const row = await knex(table).where({ [pk]: id, tenant_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ringkasan jumlah baris KBLI untuk data_list. */
async function dataList(knex: Knex, ctx: Ctx) {
    const tenantId = tenantOf(ctx);
    const countTenant = async (table: string) => countIfTable(knex, table, { tenant_id: tenantId });
    return {
        kbli: await countTenant(MD_TABLE.kbli),
    };
}

/** Daftar KBLI + nama/kode induk. */
async function kbliList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    if (!(await knex.schema.hasTable(MD_TABLE.kbli))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.kbli} as k`)
        .leftJoin(`${MD_TABLE.kbli} as induk`, 'induk.kbli_id', 'k.kbli_induk_id')
        .where('k.tenant_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['k.kbli_kode', 'k.kbli_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'k.kbli_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('k.*', 'induk.kbli_kode as kbli_induk_kode', 'induk.kbli_nama as kbli_induk_nama')
        .orderBy('k.kbli_kode', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah KBLI. */
async function kbliInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.kbli);
    const tenantId = tenantOf(ctx);
    const indukId = parseOptionalUuid(params.kbli_induk_id);
    if (indukId) {
        await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', indukId, tenantId);
    }
    const row = {
        tenant_id: tenantId,
        kbli_kode: requireText(params.kbli_kode, 'Kode KBLI wajib diisi.'),
        kbli_nama: requireText(params.kbli_nama, 'Nama KBLI wajib diisi.'),
        kbli_induk_id: indukId,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex(MD_TABLE.kbli).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'kbli', String(inserted.kbli_id), 'insert', null, inserted);
        return { result: { ok: true, kbli_id: inserted.kbli_id }, message: 'KBLI disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah KBLI. */
async function kbliUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.kbli_id, 'KBLI belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', id, tenantId);
    const indukId = parseOptionalUuid(params.kbli_induk_id);
    if (indukId === id) {
        throw errValidate(MASTER_DATA_MSG.SELF_PARENT);
    }
    if (indukId) {
        await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', indukId, tenantId);
    }
    const patch = {
        kbli_kode: requireText(params.kbli_kode, 'Kode KBLI wajib diisi.'),
        kbli_nama: requireText(params.kbli_nama, 'Nama KBLI wajib diisi.'),
        kbli_induk_id: indukId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex(MD_TABLE.kbli).where({ kbli_id: id, tenant_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'kbli', id, 'update', before, after);
        return { result: { ok: true, kbli_id: id }, message: 'KBLI diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus KBLI bila tidak punya anak / tidak dipakai vendor atau usulan. */
async function kbliDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const id = requireUuid(params.kbli_id, 'KBLI belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: MD_TABLE.kbli, where: { kbli_induk_id: id } },
        { table: 'vendor', where: { kbli_id: id } },
        { table: 'usulan', where: { kbli_id: id } },
    ]);
    await knex(MD_TABLE.kbli).where({ kbli_id: id, tenant_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'kbli', id, 'delete', before, null);
    return { result: { ok: true }, message: 'KBLI dihapus.' };
}

const masterDataKbliModule = {
    module_id: 'master-data-kbli' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx);
            case 'kbli.list':
                return kbliList(knex, ctx, params);
            case 'kbli.insert':
                return kbliInsert(knex, ctx, params);
            case 'kbli.update':
                return kbliUpdate(knex, ctx, params);
            case 'kbli.delete':
                return kbliDelete(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataKbliModule;
