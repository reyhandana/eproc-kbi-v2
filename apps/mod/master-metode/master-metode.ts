import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import {
    assertDefaultProfilJikaDiisi,
    isPgCheckViolation,
    isPgForeignKeyViolation,
    isPgUniqueViolation,
    MASTER_DATA_MSG,
    MD_TABLE,
    parseBoolean,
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

/** Jika evaluasi_metode_id diisi: milik tenant ini + boleh jadi default. */
async function assertEvaluasiMetodeDefaultFk(
    knex: Knex,
    evaluasiMetodeId: string | null,
    tenantId: string,
): Promise<void> {
    if (!evaluasiMetodeId) {
        return;
    }
    const profil = await getTenantRow(
        knex,
        MD_TABLE.evaluasiMetode,
        'evaluasi_metode_id',
        evaluasiMetodeId,
        tenantId,
    );
    assertDefaultProfilJikaDiisi(evaluasiMetodeId, String(profil.evaluasi_metode_status ?? ''));
}

/** Ringkasan jumlah baris metode & dokumen untuk data_list. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    return {
        metode: await countTenant(MD_TABLE.metode),
        dokumen_metode: await countTenant(MD_TABLE.dokumenMetode),
    };
}

/** Picklist profil evaluasi (exclude nonaktif) untuk form default metode. */
async function picklistEvaluasiMetode(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.evaluasiMetode))) {
        return [];
    }
    const { limit, offset } = parsePageLimit(params);
    const q = knex(MD_TABLE.evaluasiMetode)
        .where({ instansi_id: tenantId })
        .whereNot('evaluasi_metode_status', 'nonaktif')
        .select('evaluasi_metode_id', 'evaluasi_metode_nama', 'evaluasi_metode_status')
        .orderBy('evaluasi_metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return q;
}

/** Daftar metode + nama profil default. */
async function metodeList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.metode))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.metode} as m`)
        .leftJoin(`${MD_TABLE.evaluasiMetode} as em`, 'em.evaluasi_metode_id', 'm.evaluasi_metode_id')
        .where('m.instansi_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['m.metode_kode', 'm.metode_nama', 'm.metode_deskripsi']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'm.metode_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('m.*', 'em.evaluasi_metode_nama')
        .orderBy('m.metode_urutan', 'asc')
        .orderBy('m.metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah metode pengadaan. */
async function metodeInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.metode);
    const tenantId = await instansiOf(knex, ctx, params);
    const row = {
        instansi_id: tenantId,
        metode_kode: requireText(params.metode_kode, 'Kode metode wajib diisi.'),
        metode_nama: requireText(params.metode_nama, 'Nama metode wajib diisi.'),
        metode_deskripsi: String(params.metode_deskripsi ?? '').trim() || null,
        metode_urutan: params.metode_urutan === undefined || params.metode_urutan === ''
            ? 0
            : requireInt(params.metode_urutan, 'Urutan metode tidak valid.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    await assertEvaluasiMetodeDefaultFk(knex, row.evaluasi_metode_id, tenantId);
    try {
        const inserted = firstReturning(await knex(MD_TABLE.metode).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'metode', String(inserted.metode_id), 'insert', null, inserted);
        return { result: { ok: true, metode_id: inserted.metode_id }, message: 'Metode pengadaan disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah metode pengadaan. */
async function metodeUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.metode_id, 'Metode belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.metode, 'metode_id', id, tenantId);
    const patch = {
        metode_kode: requireText(params.metode_kode, 'Kode metode wajib diisi.'),
        metode_nama: requireText(params.metode_nama, 'Nama metode wajib diisi.'),
        metode_deskripsi: String(params.metode_deskripsi ?? '').trim() || null,
        metode_urutan: params.metode_urutan === undefined || params.metode_urutan === ''
            ? Number(before.metode_urutan ?? 0)
            : requireInt(params.metode_urutan, 'Urutan metode tidak valid.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await assertEvaluasiMetodeDefaultFk(knex, patch.evaluasi_metode_id, tenantId);
    try {
        const after = firstReturning(
            await knex(MD_TABLE.metode).where({ metode_id: id, instansi_id: tenantId }).update(patch).returning('*'),
        );
        await audit(knex, ctx, tenantId, 'metode', id, 'update', before, after);
        return { result: { ok: true, metode_id: id }, message: 'Metode pengadaan diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus metode bila tidak dirujuk pemetaan/dokumen/transaksi. */
async function metodeDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.metode_id, 'Metode belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.metode, 'metode_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: MD_TABLE.metodeTahap, where: { metode_id: id } },
        { table: MD_TABLE.dokumenMetode, where: { metode_id: id } },
        { table: 'request', where: { metode_id: id } },
        { table: 'paket', where: { metode_id: id } },
    ]);
    await knex(MD_TABLE.metode).where({ metode_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'metode', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Metode pengadaan dihapus.' };
}

/** Daftar dokumen per metode. */
async function dokumenList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.dokumenMetode))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.dokumenMetode} as d`)
        .join(`${MD_TABLE.metode} as m`, 'm.metode_id', 'd.metode_id')
        .where('d.instansi_id', tenantId);
    const metodeId = String(params.metode_id ?? '').trim();
    if (metodeId !== '') {
        void q.where('d.metode_id', requireUuid(metodeId, 'Metode belum dipilih.'));
    }
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['d.dokumen_metode_nama', 'm.metode_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'd.dokumen_metode_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('d.*', 'm.metode_kode', 'm.metode_nama')
        .orderBy('m.metode_nama', 'asc')
        .orderBy('d.dokumen_metode_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah dokumen metode. */
async function dokumenInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.dokumenMetode);
    const tenantId = await instansiOf(knex, ctx, params);
    const metodeId = requireUuid(params.metode_id, 'Metode belum dipilih.');
    await getTenantRow(knex, MD_TABLE.metode, 'metode_id', metodeId, tenantId);
    const row = {
        instansi_id: tenantId,
        metode_id: metodeId,
        dokumen_metode_nama: requireText(params.dokumen_metode_nama, 'Nama dokumen wajib diisi.'),
        dokumen_metode_wajib: parseBoolean(params.dokumen_metode_wajib, false),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    try {
        const inserted = firstReturning(await knex(MD_TABLE.dokumenMetode).insert(row).returning('*'));
        await audit(knex, ctx, tenantId, 'dokumen_metode', String(inserted.dokumen_metode_id), 'insert', null, inserted);
        return { result: { ok: true, dokumen_metode_id: inserted.dokumen_metode_id }, message: 'Dokumen metode disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah dokumen metode. */
async function dokumenUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.dokumen_metode_id, 'Dokumen belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.dokumenMetode, 'dokumen_metode_id', id, tenantId);
    const metodeId = requireUuid(params.metode_id ?? before.metode_id, 'Metode belum dipilih.');
    await getTenantRow(knex, MD_TABLE.metode, 'metode_id', metodeId, tenantId);
    const patch = {
        metode_id: metodeId,
        dokumen_metode_nama: requireText(params.dokumen_metode_nama, 'Nama dokumen wajib diisi.'),
        dokumen_metode_wajib: parseBoolean(params.dokumen_metode_wajib, Boolean(before.dokumen_metode_wajib)),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    try {
        const after = firstReturning(
            await knex(MD_TABLE.dokumenMetode)
                .where({ dokumen_metode_id: id, instansi_id: tenantId })
                .update(patch)
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'dokumen_metode', id, 'update', before, after);
        return { result: { ok: true, dokumen_metode_id: id }, message: 'Dokumen metode diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus dokumen metode. */
async function dokumenDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.dokumen_metode_id, 'Dokumen belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.dokumenMetode, 'dokumen_metode_id', id, tenantId);
    await knex(MD_TABLE.dokumenMetode).where({ dokumen_metode_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'dokumen_metode', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Dokumen metode dihapus.' };
}

const masterDataMetodeModule = {
    module_id: 'master-metode' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'metode.list':
                return metodeList(knex, ctx, params);
            case 'metode.insert':
                return metodeInsert(knex, ctx, params);
            case 'metode.update':
                return metodeUpdate(knex, ctx, params);
            case 'metode.delete':
                return metodeDelete(knex, ctx, params);
            case 'dokumen_metode.list':
                return dokumenList(knex, ctx, params);
            case 'dokumen_metode.insert':
                return dokumenInsert(knex, ctx, params);
            case 'dokumen_metode.update':
                return dokumenUpdate(knex, ctx, params);
            case 'dokumen_metode.delete':
                return dokumenDelete(knex, ctx, params);
            case 'picklist.evaluasi_metode':
                return picklistEvaluasiMetode(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataMetodeModule;
