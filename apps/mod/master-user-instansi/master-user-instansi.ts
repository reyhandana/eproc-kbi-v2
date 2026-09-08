import type { Knex } from 'knex';
import {
    picklistFwUsers,
    refreshUserInstansi,
    STR_TABLE,
    STRUKTUR_MSG,
    trimStr,
    userInstansiFromJabatan,
    uuidOrNull,
} from '../_shared/eprocStruktur.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** tenant_id sesi. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Daftar paginasi user_instansi. */
async function listUserInstansi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const keyword = trimStr(params.keyword);
    const instansiId = uuidOrNull(params.instansi_id);

    let base = knex(`${STR_TABLE.userInstansi} as ui`)
        .innerJoin('fw_users as u', 'u.user_id', 'ui.user_id')
        .innerJoin(`${STR_TABLE.instansi} as i`, 'i.instansi_id', 'ui.instansi_id')
        .where('ui.tenant_id', tenantId);
    if (instansiId) base = base.andWhere('ui.instansi_id', instansiId);
    if (keyword) {
        base = applyKeywordIlike(base, keyword, ['u.nama', 'u.username', 'i.instansi_nama', 'i.instansi_kode']);
    }

    const countRow = await base.clone().clearOrder().count({ c: '*' }).first();
    const total = Number(countRow?.c ?? 0);
    const rows = await base
        .clone()
        .select('ui.user_id', 'ui.instansi_id', 'u.nama', 'u.username', 'i.instansi_nama', 'i.instansi_kode')
        .orderBy('u.nama')
        .offset(offset)
        .limit(limit);

    const withFlag = [];
    for (const row of rows as Array<Record<string, unknown>>) {
        const fromJabatan = await userInstansiFromJabatan(knex, String(row.user_id), String(row.instansi_id));
        withFlag.push({
            ...row,
            from_jabatan: fromJabatan ? 1 : 0,
            row_key: `${row.user_id}:${row.instansi_id}`,
        });
    }
    return listResponse(withFlag, total, page, limit);
}

/** Tambah akses instansi. */
async function insertUserInstansi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const tenantId = tenantOf(ctx);
    const userId = trimStr(params.user_id);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!userId) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
    if (!instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    const inst = await knex(STR_TABLE.instansi).where({ instansi_id: instansiId, tenant_id: tenantId }).first();
    if (!inst) throw errValidate('Instansi tidak ditemukan.');
    await knex(STR_TABLE.userInstansi)
        .insert({
            user_id: userId,
            instansi_id: instansiId,
            tenant_id: tenantId,
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        })
        .onConflict(['user_id', 'instansi_id'])
        .ignore();
    return { ok: true };
}

/** Hapus akses (bukan from_jabatan). */
async function deleteUserInstansi(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    tenantOf(ctx);
    const userId = trimStr(params.user_id);
    const instansiId = uuidOrNull(params.instansi_id);
    if (!userId || !instansiId) throw errValidate(STRUKTUR_MSG.INSTANSI_ID_REQUIRED);
    if (await userInstansiFromJabatan(knex, userId, instansiId)) {
        throw errValidate(STRUKTUR_MSG.FROM_JABATAN);
    }
    await knex(STR_TABLE.userInstansi).where({ user_id: userId, instansi_id: instansiId }).del();
    return { ok: true };
}

/** Handler master-user-instansi. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);
    const tenantId = tenantOf(ctx);

    switch (key) {
        case 'data_list':
            return await listUserInstansi(knex, ctx, params);
        case 'data_insert':
            return { result: await insertUserInstansi(knex, ctx, params), message: 'Akses instansi ditambahkan' };
        case 'data_delete':
            return { result: await deleteUserInstansi(knex, ctx, params), message: 'Akses instansi dihapus' };
        case 'data_sync_user': {
            const userId = trimStr(params.user_id);
            if (!userId) throw errValidate(STRUKTUR_MSG.USER_REQUIRED);
            return {
                result: await refreshUserInstansi(knex, userId, tenantId),
                message: 'Disinkron dari jabatan aktif',
            };
        }
        case 'picklist_instansi':
            return knex(STR_TABLE.instansi)
                .where({ tenant_id: tenantId })
                .select('instansi_id', 'instansi_kode', 'instansi_nama')
                .orderBy('instansi_kode');
        case 'picklist_users':
            return await picklistFwUsers(knex, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
