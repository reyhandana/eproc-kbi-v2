import type { Knex } from 'knex';
import {
    dataDelete,
    dataGet,
    dataInsert,
    dataList,
    dataUpdate,
    userPicklist,
    vendorPicklist,
    type Ctx,
} from './service.js';

/** Handler modul vendor-user (pairing user ↔ vendor). */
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
        case 'data_list':
            return dataList(knex, ctx, params);
        case 'data_get':
            return dataGet(knex, ctx, params);
        case 'data_insert':
            return dataInsert(knex, ctx, params);
        case 'data_update':
            return dataUpdate(knex, ctx, params);
        case 'data_delete':
            return dataDelete(knex, ctx, params);
        case 'vendor_picklist':
            return vendorPicklist(knex, ctx, params);
        case 'user_picklist':
            return userPicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
