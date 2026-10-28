import type { Knex } from 'knex';
import {
    dataList,
    planGet,
    planInsert,
    planJenisPicklist,
    planMetodePicklist,
    planUnitPicklist,
    planUpdate,
    type Ctx,
} from '../_shared/eprocPlanService.js';
import { listUserJabatanForRequest } from '../_shared/eprocRequestWorkContext.js';

/** Handler form tambah/ubah paket RUP (satu tab penuh). */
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
            return dataList(knex, ctx, params);
        case 'plan_get':
            return planGet(knex, ctx, params);
        case 'plan_insert':
            return planInsert(knex, ctx, params);
        case 'plan_update':
            return planUpdate(knex, ctx, params);
        case 'plan_jenis_picklist':
            return planJenisPicklist(knex, ctx, params);
        case 'plan_unit_picklist':
            return planUnitPicklist(knex, ctx, params);
        case 'plan_metode_picklist':
            return planMetodePicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
