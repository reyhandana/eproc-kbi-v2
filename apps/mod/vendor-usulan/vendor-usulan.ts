import type { Knex } from 'knex';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';
import {
    usulanDelete,
    usulanGet,
    usulanList,
    usulanSubmit,
    type Ctx,
} from '../_shared/eprocVendorUsulanService.js';

/** Handler daftar usulan vendor. */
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
            return usulanList(knex, ctx, params);
        case 'data_get':
            return usulanGet(knex, ctx, params);
        case 'usulan_submit':
            return usulanSubmit(knex, ctx, params);
        case 'usulan_delete':
            return usulanDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
