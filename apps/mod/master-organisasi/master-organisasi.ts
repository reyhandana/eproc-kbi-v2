import type { Knex } from 'knex';
import {
    deleteJabatan,
    deleteOrganisasi,
    deleteUserJabatan,
    insertUserJabatan,
    listOrganisasi,
    listStrukturJabatan,
    picklistFwUsers,
    picklistInstansiForActor,
    picklistInstansiTenant,
    picklistLevel,
    picklistParentOrg,
    saveJabatan,
    saveOrganisasi,
    searchJabatan,
    type OrgCtx,
} from './helpers.js';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import { STRUKTUR_MSG, uuidOrNull } from '../_shared/eprocStruktur.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher. */
type Ctx = OrgCtx & {
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler modul master-organisasi. */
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
            return await listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return await listOrganisasi(knex, ctx, params);
        case 'data_insert':
            return {
                result: await saveOrganisasi(knex, ctx, 'insert', params),
                message: 'Unit kerja disimpan',
            };
        case 'data_update':
            return {
                result: await saveOrganisasi(knex, ctx, 'update', params),
                message: 'Unit kerja diubah',
            };
        case 'data_delete': {
            const oid = uuidOrNull(params.organisasi_id);
            if (!oid) throw errValidate(STRUKTUR_MSG.ORG_ID_REQUIRED);
            return { result: await deleteOrganisasi(knex, ctx, oid), message: 'Unit kerja dihapus' };
        }
        case 'jabatan_list':
            return await listStrukturJabatan(knex, { ...params, flag: 'unit' });
        case 'jabatan_search':
            return await searchJabatan(knex, ctx, params);
        case 'jabatan_insert':
            return {
                result: await saveJabatan(knex, ctx, 'insert', params),
                message: 'Jabatan disimpan',
            };
        case 'jabatan_update':
            return {
                result: await saveJabatan(knex, ctx, 'update', params),
                message: 'Jabatan diubah',
            };
        case 'jabatan_delete': {
            const jid = uuidOrNull(params.jabatan_id);
            if (!jid) throw errValidate(STRUKTUR_MSG.JABATAN_ID_REQUIRED);
            return { result: await deleteJabatan(knex, ctx, jid), message: 'Jabatan dihapus' };
        }
        case 'user_jabatan_insert':
            return {
                result: await insertUserJabatan(knex, ctx, params),
                message: 'Pejabat ditugaskan',
            };
        case 'user_jabatan_delete':
            return {
                result: await deleteUserJabatan(knex, ctx, params),
                message: 'Penugasan diakhiri',
            };
        case 'picklist_instansi':
            return await picklistInstansiTenant(knex, ctx, params);
        case 'picklist_user_instansi':
            return await picklistInstansiForActor(knex, ctx.userId);
        case 'picklist_level':
            return await picklistLevel(knex, ctx, params);
        case 'picklist_parent':
            return await picklistParentOrg(knex, ctx, params);
        case 'picklist_users':
            return await picklistFwUsers(knex, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
