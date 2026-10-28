import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import {
    listUserJabatanForRequest,
    resolveActorTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { STR_TABLE, STRUKTUR_MSG, trimStr, uuidOrNull } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id konfigurasi dari jabatan aktif (bukan meta user). */
async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    return resolveActorTenantId(knex, ctx.userId, params);
}


/** Urutan numerik dari payload (alias eoffice: sort). */
function parseSort(raw: Record<string, unknown>): number {
    const n = Number(raw.instansi_level_sort ?? raw.sort);
    if (!Number.isFinite(n) || n < 0) throw errValidate(STRUKTUR_MSG.LEVEL_SORT_REQUIRED);
    return Math.trunc(n);
}

/** Payload katalog level instansi. */
function parseLevelPayload(raw: Record<string, unknown>) {
    const nama = trimStr(raw.instansi_level_nama ?? raw.level_instansi);
    if (!nama) throw errValidate(STRUKTUR_MSG.LEVEL_NAMA_REQUIRED);
    return {
        instansi_level_nama: nama,
        instansi_level_keterangan: trimStr(raw.instansi_level_keterangan ?? raw.keterangan) || null,
        instansi_level_sort: parseSort(raw),
    };
}

/** Tolak nama/sort ganda pada katalog tenant. */
async function assertCatalogUnique(
    knex: Knex,
    tenantId: string,
    payload: { instansi_level_nama: string; instansi_level_sort: number },
    excludeId: string | null,
): Promise<void> {
    const namaQ = knex(STR_TABLE.instansiLevel)
        .where({ tenant_id: tenantId, instansi_level_nama: payload.instansi_level_nama })
        .whereNull('instansi_id');
    if (excludeId) namaQ.whereNot('instansi_level_id', excludeId);
    if (await namaQ.first('instansi_level_id')) throw errValidate(STRUKTUR_MSG.LEVEL_DUP_NAMA);

    const sortQ = knex(STR_TABLE.instansiLevel)
        .where({ tenant_id: tenantId, instansi_level_sort: payload.instansi_level_sort })
        .whereNull('instansi_id');
    if (excludeId) sortQ.whereNot('instansi_level_id', excludeId);
    if (await sortQ.first('instansi_level_id')) throw errValidate(STRUKTUR_MSG.LEVEL_DUP_SORT);
}

/** Daftar katalog level instansi. */
async function listLevels(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const keyword = trimStr(params.keyword);
    const hasKet = await knex.schema.hasColumn(STR_TABLE.instansiLevel, 'instansi_level_keterangan');
    const cols = [
        'instansi_level_id',
        'instansi_level_nama',
        'instansi_level_sort',
        knex.raw('instansi_level_nama AS level_instansi'),
        knex.raw('instansi_level_sort AS sort'),
    ];
    if (hasKet) {
        cols.push('instansi_level_keterangan', knex.raw('instansi_level_keterangan AS keterangan'));
    }
    let qb = knex(STR_TABLE.instansiLevel)
        .where({ tenant_id: tenantId })
        .whereNull('instansi_id')
        .select(cols)
        .orderBy('instansi_level_sort')
        .orderBy('instansi_level_nama');
    if (keyword) {
        const searchCols = hasKet
            ? (['instansi_level_nama', 'instansi_level_keterangan'] as const)
            : (['instansi_level_nama'] as const);
        qb = applyKeywordIlike(qb, keyword, searchCols);
    }
    return qb;
}

/** Tambah katalog. */
async function insertLevel(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const payload = parseLevelPayload(raw);
    await assertCatalogUnique(knex, tenantId, payload, null);
    const hasKet = await knex.schema.hasColumn(STR_TABLE.instansiLevel, 'instansi_level_keterangan');
    const row = {
        instansi_level_nama: payload.instansi_level_nama,
        instansi_level_sort: payload.instansi_level_sort,
        ...(hasKet ? { instansi_level_keterangan: payload.instansi_level_keterangan } : {}),
    };
    const id = randomUUID();
    await knex(STR_TABLE.instansiLevel).insert({
        instansi_level_id: id,
        tenant_id: tenantId,
        instansi_id: null,
        ...row,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    await writeAudit(knex, {
        tenantId,
        entity: 'instansi_level',
        id,
        action: 'insert',
        after: payload,
        userId: ctx.userId,
    });
    return { ok: true, instansi_level_id: id };
}

/** Ubah katalog. */
async function updateLevel(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const id = uuidOrNull(raw.instansi_level_id);
    if (!id) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
    const payload = parseLevelPayload(raw);
    await assertCatalogUnique(knex, tenantId, payload, id);
    const hasKet = await knex.schema.hasColumn(STR_TABLE.instansiLevel, 'instansi_level_keterangan');
    const row = {
        instansi_level_nama: payload.instansi_level_nama,
        instansi_level_sort: payload.instansi_level_sort,
        ...(hasKet ? { instansi_level_keterangan: payload.instansi_level_keterangan } : {}),
    };
    const n = await knex(STR_TABLE.instansiLevel)
        .where({ instansi_level_id: id, tenant_id: tenantId })
        .whereNull('instansi_id')
        .update({
            ...row,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    if (!n) throw errValidate('Data tidak ditemukan.');
    await writeAudit(knex, {
        tenantId,
        entity: 'instansi_level',
        id,
        action: 'update',
        after: payload,
        userId: ctx.userId,
    });
    return { ok: true, instansi_level_id: id };
}

/** Hapus katalog jika tidak dipakai instansi / jenjang. */
async function deleteLevel(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const id = uuidOrNull(raw.instansi_level_id);
    if (!id) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
    const instN = Number(
        (await knex(STR_TABLE.instansi).where({ level_instansi_id: id, tenant_id: tenantId }).count('* as c').first())
            ?.c ?? 0,
    );
    if (instN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const jenjangN = Number(
        (await knex(STR_TABLE.organisasiLevel).where({ instansi_level_id: id, tenant_id: tenantId }).count('* as c').first())
            ?.c ?? 0,
    );
    if (jenjangN > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.instansiLevel)
        .where({ instansi_level_id: id, tenant_id: tenantId })
        .whereNull('instansi_id')
        .del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    await writeAudit(knex, {
        tenantId,
        entity: 'instansi_level',
        id,
        action: 'delete',
        userId: ctx.userId,
    });
    return { ok: true };
}

/** Handler modul master-level-instansi. */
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
        case 'user_jabatan_list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return await listLevels(knex, ctx, params);
        case 'data_insert':
            return { result: await insertLevel(knex, ctx, params), message: 'Level instansi berhasil ditambahkan' };
        case 'data_update':
            return { result: await updateLevel(knex, ctx, params), message: 'Level instansi berhasil diubah' };
        case 'data_delete':
            return { result: await deleteLevel(knex, ctx, params), message: 'Level instansi dihapus' };
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
