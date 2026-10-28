import type { Knex } from 'knex';
import {
    dataList,
    planDelete,
    planGet,
    planImport,
    planInsert,
    planItemDelete,
    planItemInsert,
    planItemList,
    planItemUpdate,
    planJenisKontrakPicklist,
    planJenisPicklist,
    planList,
    planMetodePicklist,
    planSubmit,
    planUnitPicklist,
    planUpdate,
    planUserJabatanList,
    type Ctx,
} from '../_shared/eprocPlanService.js';

/** Handler modul plan. */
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
        case 'user_jabatan_list':
            return planUserJabatanList(knex, ctx, params);
        case 'plan_list':
            return planList(knex, ctx, params);
        case 'plan_get':
            return planGet(knex, ctx, params);
        case 'plan_insert':
            return planInsert(knex, ctx, params);
        case 'plan_update':
            return planUpdate(knex, ctx, params);
        case 'plan_submit':
            return planSubmit(knex, ctx, params);
        case 'plan_delete':
            return planDelete(knex, ctx, params);
        case 'plan_jenis_picklist':
            return planJenisPicklist(knex, ctx, params);
        case 'plan_unit_picklist':
            return planUnitPicklist(knex, ctx, params);
        case 'plan_metode_picklist':
            return planMetodePicklist(knex, ctx, params);
        case 'plan_jenis_kontrak_picklist':
            return planJenisKontrakPicklist(knex, ctx, params);
        case 'plan_item_list':
            return planItemList(knex, ctx, params);
        case 'plan_item_insert':
            return planItemInsert(knex, ctx, params);
        case 'plan_item_update':
            return planItemUpdate(knex, ctx, params);
        case 'plan_item_delete':
            return planItemDelete(knex, ctx, params);
        case 'plan_import':
            return planImport(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
