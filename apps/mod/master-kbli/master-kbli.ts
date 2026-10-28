import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    parseOptionalUuid,
    requireInt,
    requireText,
    requireUuid,
} from '../_shared/eprocMdHelpers.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorInstansiId(knex, ctx.userId, params);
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

/** Tahun edisi KBLI yang sah (1990–2100). */
function requireKbliTahun(value: unknown): number {
    const tahun = requireInt(value, 'Tahun edisi KBLI wajib diisi.');
    if (tahun < 1990 || tahun > 2100) {
        throw errValidate(MASTER_DATA_MSG.INVALID_YEAR);
    }
    return tahun;
}

/** Filter tahun list/picklist; kosong = semua edisi. */
function parseOptionalKbliTahun(value: unknown): number | null {
    if (value === null || value === undefined || value === '') {
        return null;
    }
    return requireKbliTahun(value);
}

/** True bila list dipanggil sebagai picklist induk (tanpa cap 200). */
function isPicklist(params: Record<string, unknown>): boolean {
    const v = params.picklist;
    return v === true || v === 1 || v === '1' || v === 'true';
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
    const row = await knex(table).where({ [pk]: id, instansi_id: tenantId }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Ringkasan jumlah baris KBLI + daftar tahun edisi yang ada. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    /** Tahun edisi unik di katalog tenant (desc). */
    let tahun: number[] = [];
    if (await knex.schema.hasTable(MD_TABLE.kbli)) {
        const rows = await knex(MD_TABLE.kbli)
            .where({ instansi_id: tenantId })
            .distinct('kbli_tahun')
            .orderBy('kbli_tahun', 'desc');
        tahun = rows
            .map((row) => Number((row as { kbli_tahun: number }).kbli_tahun))
            .filter((n) => Number.isFinite(n));
    }
    return {
        kbli: await countTenant(MD_TABLE.kbli),
        tahun,
    };
}

/** Daftar KBLI + nama/kode induk; picklist mengabaikan cap paginasi 200. */
async function kbliList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const picklist = isPicklist(params);
    if (!(await knex.schema.hasTable(MD_TABLE.kbli))) {
        if (picklist) {
            return [];
        }
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.kbli} as k`)
        .leftJoin(`${MD_TABLE.kbli} as induk`, 'induk.kbli_id', 'k.kbli_induk_id')
        .where('k.instansi_id', tenantId);
    const tahunFilter = parseOptionalKbliTahun(params.kbli_tahun);
    if (tahunFilter !== null) {
        q.where('k.kbli_tahun', tahunFilter);
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['k.kbli_kode', 'k.kbli_nama']);
    }
    const labelSql = knex.raw("k.kbli_kode || ' — ' || k.kbli_nama as kbli_label");
    if (picklist) {
        return q
            .clone()
            .select(
                'k.kbli_id',
                'k.kbli_tahun',
                'k.kbli_kode',
                'k.kbli_nama',
                'k.kbli_induk_id',
                labelSql,
            )
            .orderBy('k.kbli_kode', 'asc')
            .limit(5000);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'k.kbli_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('k.*', 'induk.kbli_kode as kbli_induk_kode', 'induk.kbli_nama as kbli_induk_nama', labelSql)
        .orderBy([{ column: 'k.kbli_tahun', order: 'desc' }, { column: 'k.kbli_kode', order: 'asc' }])
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Pastikan induk ada di tenant dan edisi tahun yang sama. */
async function assertIndukSameYear(
    knex: Knex,
    tenantId: string,
    indukId: string,
    tahun: number,
): Promise<void> {
    const induk = await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', indukId, tenantId);
    if (Number(induk.kbli_tahun) !== tahun) {
        throw errValidate(MASTER_DATA_MSG.PARENT_YEAR_MISMATCH);
    }
}

/** Tambah KBLI. */
async function kbliInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.kbli);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahun = requireKbliTahun(params.kbli_tahun);
    const indukId = parseOptionalUuid(params.kbli_induk_id);
    if (indukId) {
        await assertIndukSameYear(knex, tenantId, indukId, tahun);
    }
    const row = {
        instansi_id: tenantId,
        kbli_tahun: tahun,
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
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.kbli_id, 'KBLI belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', id, tenantId);
    const tahun = requireKbliTahun(params.kbli_tahun);
    const indukId = parseOptionalUuid(params.kbli_induk_id);
    if (indukId === id) {
        throw errValidate(MASTER_DATA_MSG.SELF_PARENT);
    }
    if (indukId) {
        await assertIndukSameYear(knex, tenantId, indukId, tahun);
    }
    const patch = {
        kbli_tahun: tahun,
        kbli_kode: requireText(params.kbli_kode, 'Kode KBLI wajib diisi.'),
        kbli_nama: requireText(params.kbli_nama, 'Nama KBLI wajib diisi.'),
        kbli_induk_id: indukId,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex(MD_TABLE.kbli).where({ kbli_id: id, instansi_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'kbli', id, 'update', before, after);
        return { result: { ok: true, kbli_id: id }, message: 'KBLI diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus KBLI bila tidak punya anak / tidak dipakai vendor atau usulan. */
async function kbliDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.kbli_id, 'KBLI belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.kbli, 'kbli_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: MD_TABLE.kbli, where: { kbli_induk_id: id } },
        { table: 'vendor', where: { kbli_id: id } },
        { table: 'request', where: { kbli_id: id } },
    ]);
    await knex(MD_TABLE.kbli).where({ kbli_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'kbli', id, 'delete', before, null);
    return { result: { ok: true }, message: 'KBLI dihapus.' };
}

const masterDataKbliModule = {
    module_id: 'master-kbli' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'kbli.list':
                return kbliList(knex, ctx, params);
            case 'kbli.insert':
                return kbliInsert(knex, ctx, params);
            case 'kbli.update':
                return kbliUpdate(knex, ctx, params);
            case 'kbli.delete':
                return kbliDelete(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataKbliModule;
