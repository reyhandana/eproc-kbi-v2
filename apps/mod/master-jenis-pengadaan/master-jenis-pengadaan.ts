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
    parseOptionalUuid,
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

/** Jika evaluasi_metode_id diisi: milik tenant + boleh jadi default. */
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

/** Ringkasan jumlah baris jenis pengadaan untuk data_list. */
async function dataList(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await instansiOf(knex, ctx, params);
    const countTenant = async (table: string) => countIfTable(knex, table, { instansi_id: tenantId });
    return {
        jenis_pengadaan: await countTenant(MD_TABLE.jenisPengadaan),
    };
}

/** Picklist profil evaluasi (exclude nonaktif) untuk form default jenis. */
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

/** Daftar jenis pengadaan + nama profil default. */
async function jenisList(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    if (!(await knex.schema.hasTable(MD_TABLE.jenisPengadaan))) {
        const { page, limit } = parsePageLimit(params);
        return listResponse([], 0, page, limit);
    }
    const { page, limit, offset } = parsePageLimit(params);
    const q = knex(`${MD_TABLE.jenisPengadaan} as j`)
        .leftJoin(`${MD_TABLE.evaluasiMetode} as em`, 'em.evaluasi_metode_id', 'j.evaluasi_metode_id')
        .where('j.instansi_id', tenantId);
    const kw = keywordOf(params);
    if (kw !== '') {
        applyKeywordIlike(q, kw, ['j.jenis_pengadaan_nama', 'em.evaluasi_metode_nama']);
    }
    const countRow = await q.clone().clearSelect().clearOrder().countDistinct({ c: 'j.jenis_pengadaan_id' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);
    const rows = await q
        .clone()
        .select('j.*', 'em.evaluasi_metode_nama')
        .orderBy('j.jenis_pengadaan_nama', 'asc')
        .offset(offset)
        .limit(limit);
    return listResponse(rows, total, page, limit);
}

/** Tambah jenis pengadaan. */
async function jenisInsert(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    await assertTable(knex, MD_TABLE.jenisPengadaan);
    const tenantId = await instansiOf(knex, ctx, params);
    const row = {
        instansi_id: tenantId,
        jenis_pengadaan_nama: requireText(params.jenis_pengadaan_nama, 'Nama jenis pengadaan wajib diisi.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        created_by: ctx.userId,
        updated_by: ctx.userId,
    };
    await assertEvaluasiMetodeDefaultFk(knex, row.evaluasi_metode_id, tenantId);
    try {
        const inserted = firstReturning(await knex(MD_TABLE.jenisPengadaan).insert(row).returning('*'));
        await audit(
            knex,
            ctx,
            tenantId,
            'jenis_pengadaan',
            String(inserted.jenis_pengadaan_id),
            'insert',
            null,
            inserted,
        );
        return { result: { ok: true, jenis_pengadaan_id: inserted.jenis_pengadaan_id }, message: 'Jenis pengadaan disimpan.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Ubah jenis pengadaan. */
async function jenisUpdate(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_pengadaan_id, 'Jenis pengadaan belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.jenisPengadaan, 'jenis_pengadaan_id', id, tenantId);
    const patch = {
        jenis_pengadaan_nama: requireText(params.jenis_pengadaan_nama, 'Nama jenis pengadaan wajib diisi.'),
        evaluasi_metode_id: parseOptionalUuid(params.evaluasi_metode_id),
        updated_by: ctx.userId,
        updated_at: knex.fn.now(),
    };
    await assertEvaluasiMetodeDefaultFk(knex, patch.evaluasi_metode_id, tenantId);
    try {
        const after = firstReturning(
            await knex(MD_TABLE.jenisPengadaan)
                .where({ jenis_pengadaan_id: id, instansi_id: tenantId })
                .update(patch)
                .returning('*'),
        );
        await audit(knex, ctx, tenantId, 'jenis_pengadaan', id, 'update', before, after);
        return { result: { ok: true, jenis_pengadaan_id: id }, message: 'Jenis pengadaan diperbarui.' };
    } catch (e) {
        reraiseDb(e);
    }
}

/** Hapus jenis pengadaan bila tidak dirujuk transaksi. */
async function jenisDelete(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await instansiOf(knex, ctx, params);
    const id = requireUuid(params.jenis_pengadaan_id, 'Jenis pengadaan belum dipilih.');
    const before = await getTenantRow(knex, MD_TABLE.jenisPengadaan, 'jenis_pengadaan_id', id, tenantId);
    await assertNotReferenced(knex, [
        { table: 'request', where: { jenis_pengadaan_id: id } },
        { table: 'paket', where: { jenis_pengadaan_id: id } },
    ]);
    await knex(MD_TABLE.jenisPengadaan).where({ jenis_pengadaan_id: id, instansi_id: tenantId }).delete();
    await audit(knex, ctx, tenantId, 'jenis_pengadaan', id, 'delete', before, null);
    return { result: { ok: true }, message: 'Jenis pengadaan dihapus.' };
}

const masterDataJenisPengadaanModule = {
    module_id: 'master-jenis-pengadaan' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return dataList(knex, ctx, params);
            case 'jenis_pengadaan.list':
                return jenisList(knex, ctx, params);
            case 'jenis_pengadaan.insert':
                return jenisInsert(knex, ctx, params);
            case 'jenis_pengadaan.update':
                return jenisUpdate(knex, ctx, params);
            case 'jenis_pengadaan.delete':
                return jenisDelete(knex, ctx, params);
            case 'picklist.evaluasi_metode':
                return picklistEvaluasiMetode(knex, ctx, params);
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default masterDataJenisPengadaanModule;
