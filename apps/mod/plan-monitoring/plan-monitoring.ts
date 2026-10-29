import type { Knex } from 'knex';
import {
    planJenisPicklist,
    planMetodePicklist,
    planMonitoringDataList,
    planMonitoringGet,
    planMonitoringList,
    planMonitoringUnitPicklist,
    planUserJabatanList,
    type Ctx,
} from '../_shared/eprocPlanService.js';

/** Handler modul plan-monitoring (Monitoring RUP lintas unit instansi). */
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
            return planMonitoringDataList(knex, ctx, params);
        case 'user_jabatan_list':
            return planUserJabatanList(knex, ctx, params);
        case 'monitoring_list':
            return planMonitoringList(knex, ctx, params);
        case 'monitoring_get':
            return planMonitoringGet(knex, ctx, params);
        case 'monitoring_jenis_picklist':
            return planJenisPicklist(knex, ctx, params);
        case 'monitoring_unit_picklist':
            return planMonitoringUnitPicklist(knex, ctx, params);
        case 'monitoring_metode_picklist':
            return planMetodePicklist(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
