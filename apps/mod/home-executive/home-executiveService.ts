import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { getExecutiveHomeSummaryDummy, type ExecutiveHomeSummary } from './home-executiveDummy.js';
import { getExecutiveHomeSummaryLive } from './home-executiveServiceLive.js';
import { resolveExecutiveHomeDataSource } from './home-executiveSource.js';

/** Arahkan beranda eksekutif ke live atau dummy. */
export async function getExecutiveHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<ExecutiveHomeSummary> {
    const source = resolveExecutiveHomeDataSource(params);
    if (source === 'dummy') {
        return getExecutiveHomeSummaryDummy(params);
    }
    return getExecutiveHomeSummaryLive(knex, ctx, params);
}
