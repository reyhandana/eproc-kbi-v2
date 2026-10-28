import type { Knex } from 'knex';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import {
    blacklistExport,
    blacklistFileUpload,
    blacklistGet,
    blacklistInsert,
    blacklistList,
    blacklistRevoke,
    vendorPicklist,
    type Ctx,
} from './service.js';

/** Handler modul vendor-blacklist. */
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
            return blacklistList(knex, ctx, params);
        case 'blacklist_get':
            return blacklistGet(knex, ctx, params);
        case 'blacklist_insert':
            return blacklistInsert(knex, ctx, params);
        case 'blacklist_revoke':
            return blacklistRevoke(knex, ctx, params);
        case 'blacklist_file_upload':
            return blacklistFileUpload(knex, ctx, params);
        case 'blacklist_export':
            return blacklistExport(knex, ctx, params);
        case 'vendor_picklist':
            return vendorPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
