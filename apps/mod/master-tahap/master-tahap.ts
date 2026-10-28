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
    parseModuleIds,
    parseOptionalBobot,
    parseOptionalNumber,
    requireInt,
    requireText,
    requireUuid,
    TAHAP_KATEGORI,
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

/** Durasi default tahap (hari) untuk SLA; kosong = belum ditetapkan. */
function parseOptionalDefaultDay(value: unknown): number | null {
    const n = parseOptionalNumber(value);
    if (n === null) {
        return null;
    }
    if (!Number.isInteger(n) || n < 0) {
        throw errValidate('Default hari harus bilangan bulat 0 atau lebih.');
    }
    return n;
}

/** Urutan tampilan katalog; kosong → 0. */
function parseTahapUrutan(value: unknown, fallback = 0): number {
    if (value === undefined || value === null || value === '') {
        return fallback;
    }
    return requireInt(value, 'Urutan tahap tidak valid.');
}

/** True bila kolom tahap_urutan sudah ada (skrip 267). */
async function hasTahapUrutan(knex: Knex): Promise<boolean> {
    return knex.schema.hasColumn(MD_TABLE.tahap, 'tahap_urutan');
}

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

/** Ambil satu baris katalog global (tanpa instansi_id). */
async function getGlobalRow(
    knex: Knex,
    table: string,
    pk: string,
    id: string,
): Promise<Record<string, unknown>> {
    await assertTable(knex, table);
    const row = await knex(table).where({ [pk]: id }).first();
    if (!row) {
        throw errValidate(MASTER_DATA_MSG.NOT_FOUND);
    }
    return row as Record<string, unknown>;
}

/** Validasi kategori tahap DDL. */
function requireTahapKategori(raw: unknown): string {
    const v = requireText(raw, 'Kategori tahap wajib dipilih.');
    if (!(TAHAP_KATEGORI as readonly string[]).includes(v)) {
        throw errValidate(MASTER_DATA_MSG.INVALID_KATEGORI);
    }
    return v;
}

/** Kategori dari payload, atau fallback (UI form tidak lagi mengisi kategori). */
function resolveTahapKategori(raw: unknown, fallback: string): string {
    const text = String(raw ?? '').trim();
    if (text === '') {
        return requireTahapKategori(fallback);
    }
    return requireTahapKategori(text);
}

/** True bila payload secara eksplisit mengirim module_ids (termasuk array kosong). */
function hasModuleIdsParam(params: Record<string, unknown>): boolean {
    return Object.prototype.hasOwnProperty.call(params, 'module_ids');
}

/** Ringkasan jumlah baris tahap (global) & kriteria (tenant). */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countGlobal = async (table: string) => {
        if (!(await knex.schema.hasTable(table))) {
            return 0;
        }
        const row = await knex(table).count({ c: '*' }).first();
        return countNum(row as Record<string, unknown> | undefined);
    };
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    return {
        tahap: await countGlobal(MD_TABLE.tahap),
        kriteria_evaluasi: await countTenant(MD_TABLE.kriteriaEvaluasi),
    };
}

/** Pastikan semua module_id ada di fw_modules. */
async function assertFwModulesExist(knex: Knex, moduleIds: string[]): Promise<void> {
    if (moduleIds.length === 0) {
        return;
    }
    const rows = (await knex('fw_modules').whereIn('module_id', moduleIds).select('module_id')) as Array<{
        module_id: string;
    }>;
    if (rows.length !== moduleIds.length) {
        throw errValidate(MASTER_DATA_MSG.INVALID_MODULE);
    }
}

/** Ganti tautan tahap–modul sesuai daftar terpilih. */
async function syncTahapModules(
    knex: Knex,
    tahapId: string,
    moduleIds: string[],
    userId: string,
): Promise<void> {
    await assertTable(knex, MD_TABLE.tahapModule);
    await assertFwModulesExist(knex, moduleIds);
    const existing = (await knex(MD_TABLE.tahapModule).where({ tahap_id: tahapId }).pluck('module_id')) as string[];
    const want = new Set(moduleIds);
    const have = new Set(existing);
    const toDelete = existing.filter((id) => !want.has(id));
    const toInsert = moduleIds.filter((id) => !have.has(id));
    if (toDelete.length > 0) {
        await knex(MD_TABLE.tahapModule).where({ tahap_id: tahapId }).whereIn('module_id', toDelete).delete();
    }
    if (toInsert.length > 0) {
        await knex(MD_TABLE.tahapModule).insert(
            toInsert.map((moduleId) => ({
                tahap_id: tahapId,
                module_id: moduleId,
                created_by: userId,
                updated_by: userId,
            })),
        );
    }
}

/** Picklist fw_modules aktif untuk form tahap. */
async function picklistFwModules(knex: Knex, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable('fw_modules'))) {
        return [];
    }
    const q = knex('fw_modules').where({ active: 1 });
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['module_id', 'name', 'description']);
    }
    return q
        .select('module_id', 'name', 'menu', 'icon')
        .orderBy('sort_order', 'asc')
        .orderBy('name', 'asc')
        .limit(400);
}

/** Daftar tahap katalog global + modul terkait. */
async function tahapList(knex: Knex, params: Record<string, unknown>) {
    if (!(await knex.schema.hasTable(MD_TABLE.tahap))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.tahap} as t`);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['t.tahap_kode', 't.tahap_nama', 't.tahap_kategori']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().count({ c: 't.tahap_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const hasLink = await knex.schema.hasTable(MD_TABLE.tahapModule);
    const orderUrutan = await hasTahapUrutan(knex);
    let listQ = hasLink
        ? q
              .clone()
              .leftJoin(`${MD_TABLE.tahapModule} as tm`, 'tm.tahap_id', 't.tahap_id')
              .leftJoin('fw_modules as m', 'm.module_id', 'tm.module_id')
              .select(
                  't.*',
                  knex.raw(
                      "coalesce(array_agg(tm.module_id ORDER BY m.name) FILTER (WHERE tm.module_id IS NOT NULL), '{}') as module_ids",
                  ),
                  knex.raw("string_agg(m.name, ', ' ORDER BY m.name) as module_nama"),
              )
              .groupBy('t.tahap_id')
        : q.clone().select('t.*');
    if (orderUrutan) {
        listQ = listQ.orderBy('t.tahap_urutan', 'asc').orderBy('t.tahap_nama', 'asc');
    } else {
        listQ = listQ.orderBy('t.tahap_kode', 'asc');
    }
    const rows = await listQ.offset(offset).limit(limit);
    const mapped = (rows as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        module_ids: parseModuleIds(row.module_ids),
    }));
    return listResponse(mapped, total, page, limit);
}

/** Tambah tahap katalog. */
async function tahapInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.tahap);
    const tenantId = await instansiOf(knex, ctx, params);
    const hasDefaultDay = await knex.schema.hasColumn(MD_TABLE.tahap, 'default_day');
    const withUrutan = await hasTahapUrutan(knex);
    const row: Record<string, unknown> = {
        tahap_kode: requireText(params.tahap_kode, 'Kode tahap wajib diisi.'),
        tahap_nama: requireText(params.tahap_nama, 'Nama tahap wajib diisi.'),
        tahap_kategori: resolveTahapKategori(params.tahap_kategori, 'Konfigurabel'),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    if (hasDefaultDay) {
        row.default_day = parseOptionalDefaultDay(params.default_day);
    }
    if (withUrutan) {
        row.tahap_urutan = parseTahapUrutan(params.tahap_urutan, 0);
    }
    try {
        const inserted = firstReturning(await knex(MD_TABLE.tahap).insert(row).returning('*'));
        if (hasModuleIdsParam(params) && (await knex.schema.hasTable(MD_TABLE.tahapModule))) {
            await syncTahapModules(knex, String(inserted.tahap_id), parseModuleIds(params.module_ids), ctx.userId);
        }
        await audit(knex, ctx, tenantId, 'tahap', String(inserted.tahap_id), 'insert', null, inserted);
        return { result: { ok: true, tahap_id: inserted.tahap_id }, message: 'Tahap disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah tahap katalog. */
async function tahapUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.tahap_id, 'Tahap belum dipilih.');
    const before = await getGlobalRow(knex, MD_TABLE.tahap, 'tahap_id', id);
    const hasDefaultDay = await knex.schema.hasColumn(MD_TABLE.tahap, 'default_day');
    const withUrutan = await hasTahapUrutan(knex);
    const patch: Record<string, unknown> = {
        tahap_kode: requireText(params.tahap_kode, 'Kode tahap wajib diisi.'),
        tahap_nama: requireText(params.tahap_nama, 'Nama tahap wajib diisi.'),
        tahap_kategori: resolveTahapKategori(params.tahap_kategori, String(before.tahap_kategori ?? 'Konfigurabel')),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    if (hasDefaultDay) {
        patch.default_day = parseOptionalDefaultDay(params.default_day);
    }
    if (withUrutan) {
        patch.tahap_urutan = parseTahapUrutan(params.tahap_urutan, Number(before.tahap_urutan ?? 0));
    }
    try {
        const after = firstReturning(
            await knex(MD_TABLE.tahap).where({ tahap_id: id }).update(patch).returning('*'),
        );
        if (hasModuleIdsParam(params) && (await knex.schema.hasTable(MD_TABLE.tahapModule))) {
            await syncTahapModules(knex, id, parseModuleIds(params.module_ids), ctx.userId);
        }
        await audit(knex, ctx, tenantId, 'tahap', id, 'update', before, after);
        return { result: { ok: true, tahap_id: id }, message: 'Tahap diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus tahap bila tidak terpetakan / tidak punya kriteria. */
async function tahapDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.tahap_id, 'Tahap belum dipilih.');
    const before = await getGlobalRow(knex, MD_TABLE.tahap, 'tahap_id', id);
    await assertNotReferenced(knex, [
        { table: MD_TABLE.metodeTahap, where: { tahap_id: id } },
        { table: MD_TABLE.kriteriaEvaluasi, where: { tahap_id: id } },
        { table: 'paket_tahap', where: { tahap_id: id } },
    ]);
    try {
        await knex(MD_TABLE.tahap).where({ tahap_id: id }).delete();
    } catch (e) {
        reraiseDb(e);
    }
    await audit(knex, ctx, tenantId, 'tahap', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Tahap dihapus.' };
}

/** Daftar kriteria per tahap. */
async function kriteriaList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.kriteriaEvaluasi))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.kriteriaEvaluasi} as ke`)
        .join(`${MD_TABLE.tahap} as t`, 't.tahap_id', 'ke.tahap_id')
        .where('ke.instansi_id', tenantId);
    const tahapId = String(params.tahap_id ?? '').trim();
    if (tahapId !== '') {
        void q.where('ke.tahap_id', requireUuid(tahapId, 'Tahap belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['ke.kriteria_nama', 'ke.kriteria_kategori', 't.tahap_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'ke.kriteria_evaluasi_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const orderUrutan = await hasTahapUrutan(knex);
    let listQ = q.clone().select('ke.*', 't.tahap_kode', 't.tahap_nama');
    if (orderUrutan) {
        listQ = listQ.orderBy('t.tahap_urutan', 'asc').orderBy('t.tahap_nama', 'asc');
    } else {
        listQ = listQ.orderBy('t.tahap_kode', 'asc');
    }
    const rows = await listQ.orderBy('ke.kriteria_nama', 'asc').offset(offset).limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah kriteria tahap. */
async function kriteriaInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.kriteriaEvaluasi);
    const tenantId = await instansiOf(knex, ctx, params);
    const tahapId = requireUuid(params.tahap_id, 'Tahap belum dipilih.');
    await getGlobalRow(knex, MD_TABLE.tahap, 'tahap_id', tahapId);
    const row = {
        instansi_id: tenantId,
        tahap_id: tahapId,
        kriteria_nama: requireText(params.kriteria_nama, 'Nama kriteria wajib diisi.'),
        kriteria_bobot: parseOptionalBobot(params.kriteria_bobot),
        kriteria_kategori: String(params.kriteria_kategori ?? '').trim() || null,
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex(MD_TABLE.kriteriaEvaluasi).insert(row).returning('*'));
        await audit(
            knex,
            ctx,
            tenantId,
            'kriteria_evaluasi',
            String(inserted.kriteria_evaluasi_id),
            'insert',
            null,
            inserted,
        );
        return {
            result: { ok: true, kriteria_evaluasi_id: inserted.kriteria_evaluasi_id },
            message: 'Kriteria disimpan.',
        };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah kriteria tahap. */
async function kriteriaUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.kriteria_evaluasi_id, 'Kriteria belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.kriteriaEvaluasi, 'kriteria_evaluasi_id', id, tenantId);
    const tahapId = requireUuid(params.tahap_id ?? before.tahap_id, 'Tahap belum dipilih.');
    await getGlobalRow(knex, MD_TABLE.tahap, 'tahap_id', tahapId);
    const patch = {
        tahap_id: tahapId,
        kriteria_nama: requireText(params.kriteria_nama, 'Nama kriteria wajib diisi.'),
        kriteria_bobot: parseOptionalBobot(params.kriteria_bobot),
        kriteria_kategori: String(params.kriteria_kategori ?? '').trim() || null,
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex(MD_TABLE.kriteriaEvaluasi)
                .where({ kriteria_evaluasi_id: id, instansi_id: tenantId })
                .update(patch)
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'kriteria_evaluasi', id, 'update', before, after);
        return { result: { ok: true, kriteria_evaluasi_id: id }, message: 'Kriteria diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus kriteria tahap. */
async function kriteriaDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.kriteria_evaluasi_id, 'Kriteria belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.kriteriaEvaluasi, 'kriteria_evaluasi_id', id, tenantId);
    await knex(MD_TABLE.kriteriaEvaluasi).where({ kriteria_evaluasi_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'kriteria_evaluasi', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Kriteria dihapus.' };
}

const masterDataTahapModule = {
    module_id: 'master-tahap' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'tahap.list':
                return tahapList(knex, params);
            case 'tahap.insert':
                return tahapInsert(knex, ctx, params);
            case 'tahap.update':
                return tahapUpdate(knex, ctx, params);
            case 'tahap.delete':
                return tahapDelete(knex, ctx, params);
            case 'picklist.fw_modules':
                return picklistFwModules(knex, params);
            case 'kriteria_evaluasi.list':
                return kriteriaList(knex, ctx, params);
            case 'kriteria_evaluasi.insert':
                return kriteriaInsert(knex, ctx, params);
            case 'kriteria_evaluasi.update':
                return kriteriaUpdate(knex, ctx, params);
            case 'kriteria_evaluasi.delete':
                return kriteriaDelete(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataTahapModule;
