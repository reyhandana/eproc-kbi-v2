import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { getProcurementHomeSummaryDummy, type ProcurementHomeSummary } from './dashboardDummy.js';
import { getProcurementHomeSummaryLive } from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Arahkan beranda pengadaan ke live atau dummy. */
export async function getProcurementHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<ProcurementHomeSummary> {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') {
        return getProcurementHomeSummaryDummy(params);
    }
    return getProcurementHomeSummaryLive(knex, ctx);
}
