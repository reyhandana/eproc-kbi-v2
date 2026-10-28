import type { Knex } from 'knex';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import {
    dataList,
    usulanGet,
    usulanInsert,
    usulanUpdate,
    type Ctx,
} from '../_shared/eprocVendorUsulanService.js';

/** Handler form usulan vendor (tab penuh). */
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
            return dataList(knex, ctx);
        case 'usulan_get':
            return usulanGet(knex, ctx, params);
        case 'usulan_insert':
            return usulanInsert(knex, ctx, params);
        case 'usulan_update':
            return usulanUpdate(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
