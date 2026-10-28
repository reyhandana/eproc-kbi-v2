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


/** Pastikan level instansi milik tenant. */
async function assertLevelInstansi(knex: Knex, tenantId: string, levelId: string): Promise<void> {
    const row = await knex(STR_TABLE.instansiLevel)
        .where({ instansi_level_id: levelId, tenant_id: tenantId })
        .first('instansi_level_id');
    if (!row) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
}

/** Urutan jenjang (alias eoffice: level_sort). */
function parseSort(raw: Record<string, unknown>): number {
    const n = Number(raw.organisasi_level_sort ?? raw.level_sort);
    if (!Number.isFinite(n) || n < 0) throw errValidate(STRUKTUR_MSG.LEVEL_SORT_REQUIRED);
    return Math.trunc(n);
}

/** Payload jenjang unit. */
function parseJenjangPayload(raw: Record<string, unknown>) {
    const nama = trimStr(raw.organisasi_level_nama ?? raw.level_nama);
    if (!nama) throw errValidate(STRUKTUR_MSG.LEVEL_NAMA_REQUIRED);
    const levelInstansiId = uuidOrNull(raw.instansi_level_id);
    if (!levelInstansiId) throw errValidate(STRUKTUR_MSG.LEVEL_REQUIRED);
    return {
        instansi_level_id: levelInstansiId,
        organisasi_level_nama: nama,
        organisasi_level_jabatan: trimStr(raw.organisasi_level_jabatan ?? raw.level_jabatan) || null,
        organisasi_level_sort: parseSort(raw),
    };
}

/** Tolak nama/sort ganda per level instansi. */
async function assertJenjangUnique(
    knex: Knex,
    tenantId: string,
    payload: { instansi_level_id: string; organisasi_level_nama: string; organisasi_level_sort: number },
    excludeId: string | null,
): Promise<void> {
    const namaQ = knex(STR_TABLE.organisasiLevel).where({
        tenant_id: tenantId,
        instansi_level_id: payload.instansi_level_id,
        organisasi_level_nama: payload.organisasi_level_nama,
    });
    if (excludeId) namaQ.whereNot('organisasi_level_id', excludeId);
    if (await namaQ.first('organisasi_level_id')) throw errValidate(STRUKTUR_MSG.LEVEL_DUP_NAMA);

    const sortQ = knex(STR_TABLE.organisasiLevel).where({
        tenant_id: tenantId,
        instansi_level_id: payload.instansi_level_id,
        organisasi_level_sort: payload.organisasi_level_sort,
    });
    if (excludeId) sortQ.whereNot('organisasi_level_id', excludeId);
    if (await sortQ.first('organisasi_level_id')) throw errValidate(STRUKTUR_MSG.LEVEL_DUP_SORT);
}

/** Daftar jenjang untuk satu level instansi. */
async function listJenjang(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, params);
    const levelId = uuidOrNull(params.instansi_level_id);
    if (!levelId) return [];
    await assertLevelInstansi(knex, tenantId, levelId);
    const keyword = trimStr(params.keyword);
    let qb = knex(STR_TABLE.organisasiLevel)
        .where({ tenant_id: tenantId, instansi_level_id: levelId })
        .select(
            'organisasi_level_id',
            'instansi_level_id',
            'organisasi_level_nama',
            'organisasi_level_jabatan',
            'organisasi_level_sort',
            knex.raw('organisasi_level_nama AS level_nama'),
            knex.raw('organisasi_level_jabatan AS level_jabatan'),
            knex.raw('organisasi_level_sort AS level_sort'),
        )
        .orderBy('organisasi_level_sort')
        .orderBy('organisasi_level_nama');
    if (keyword) {
        qb = applyKeywordIlike(qb, keyword, ['organisasi_level_nama', 'organisasi_level_jabatan']);
    }
    return qb;
}

/** Tambah jenjang. */
async function insertJenjang(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const payload = parseJenjangPayload(raw);
    await assertLevelInstansi(knex, tenantId, payload.instansi_level_id);
    await assertJenjangUnique(knex, tenantId, payload, null);
    const id = randomUUID();
    await knex(STR_TABLE.organisasiLevel).insert({
        organisasi_level_id: id,
        tenant_id: tenantId,
        ...payload,
        created_by: ctx.userId,
        updated_by: ctx.userId,
        created_at: knex.fn.now(),
        updated_at: knex.fn.now(),
    });
    await writeAudit(knex, {
        tenantId,
        entity: 'organisasi_level',
        id,
        action: 'insert',
        after: payload,
        userId: ctx.userId,
    });
    return { ok: true, organisasi_level_id: id };
}

/** Ubah jenjang. */
async function updateJenjang(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const id = uuidOrNull(raw.organisasi_level_id);
    if (!id) throw errValidate('Jenjang wajib dipilih.');
    const payload = parseJenjangPayload(raw);
    await assertLevelInstansi(knex, tenantId, payload.instansi_level_id);
    await assertJenjangUnique(knex, tenantId, payload, id);
    const n = await knex(STR_TABLE.organisasiLevel)
        .where({ organisasi_level_id: id, tenant_id: tenantId })
        .update({
            ...payload,
            updated_by: ctx.userId,
            updated_at: knex.fn.now(),
        });
    if (!n) throw errValidate('Data tidak ditemukan.');
    await writeAudit(knex, {
        tenantId,
        entity: 'organisasi_level',
        id,
        action: 'update',
        after: payload,
        userId: ctx.userId,
    });
    return { ok: true, organisasi_level_id: id };
}

/** Hapus jenjang jika tidak ada unit dengan sort yang sama. */
async function deleteJenjang(knex: Knex, ctx: Ctx, raw: Record<string, unknown>) {
    const tenantId = await tenantOf(knex, ctx, raw);
    const id = uuidOrNull(raw.organisasi_level_id);
    if (!id) throw errValidate('Jenjang wajib dipilih.');
    const row = await knex(STR_TABLE.organisasiLevel)
        .where({ organisasi_level_id: id, tenant_id: tenantId })
        .first('instansi_level_id', 'organisasi_level_sort');
    if (!row) throw errValidate('Data tidak ditemukan.');
    const used = Number(
        (
            await knex(`${STR_TABLE.organisasi} as o`)
                .innerJoin(`${STR_TABLE.instansi} as i`, 'i.instansi_id', 'o.instansi_id')
                .where('i.tenant_id', tenantId)
                .where('i.level_instansi_id', row.instansi_level_id)
                .where('o.level_sort', row.organisasi_level_sort)
                .count('* as c')
                .first()
        )?.c ?? 0,
    );
    if (used > 0) throw errValidate(STRUKTUR_MSG.STILL_REFERENCED);
    const n = await knex(STR_TABLE.organisasiLevel).where({ organisasi_level_id: id, tenant_id: tenantId }).del();
    if (!n) throw errValidate('Data tidak ditemukan.');
    await writeAudit(knex, {
        tenantId,
        entity: 'organisasi_level',
        id,
        action: 'delete',
        userId: ctx.userId,
    });
    return { ok: true };
}

/** Picklist katalog level instansi (filter toolbar). */
async function picklistLevelInstansi(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}) {
    const tenantId = await tenantOf(knex, ctx, params);
    return knex(STR_TABLE.instansiLevel)
        .where({ tenant_id: tenantId })
        .whereNull('instansi_id')
        .select(
            'instansi_level_id',
            'instansi_level_nama',
            'instansi_level_sort',
            knex.raw('instansi_level_nama AS level_instansi'),
            knex.raw('instansi_level_sort AS sort'),
        )
        .orderBy('instansi_level_sort')
        .orderBy('instansi_level_nama');
}

/** Handler modul master-level. */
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
            return await listJenjang(knex, ctx, params);
        case 'data_insert':
            return { result: await insertJenjang(knex, ctx, params), message: 'Jenjang berhasil ditambahkan' };
        case 'data_update':
            return { result: await updateJenjang(knex, ctx, params), message: 'Jenjang berhasil diubah' };
        case 'data_delete':
            return { result: await deleteJenjang(knex, ctx, params), message: 'Jenjang dihapus' };
        case 'picklist_level_instansi':
            return await picklistLevelInstansi(knex, ctx);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
