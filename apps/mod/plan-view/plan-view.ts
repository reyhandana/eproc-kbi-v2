import type { Knex } from 'knex';
import {
    dataList,
    planDelete,
    planGet,
    planMonitoringGet,
    planSubmit,
    planUserJabatanList,
    type Ctx,
} from '../_shared/eprocPlanService.js';

/** Context dispatcher modul (subset yang dipakai). */
type ViewCtx = Ctx;

/** Detail paket — scope menurut modul sumber (monitoring = instansi + dikirim). */
async function planGetForView(knex: Knex, ctx: ViewCtx, params: Record<string, unknown>) {
    const from = String(params.from_module_id ?? '').trim();
    if (from === 'plan-monitoring') {
        return planMonitoringGet(knex, ctx, params);
    }
    return planGet(knex, ctx, params, 'organisasi');
}

/** Handler modul plan-view (profil paket RUP). */
export async function handle(
    knex: Knex,
    ctx: ViewCtx,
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
        case 'plan_get':
            return planGetForView(knex, ctx, params);
        case 'plan_submit':
            return planSubmit(knex, ctx, params);
        case 'plan_delete':
            return planDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
