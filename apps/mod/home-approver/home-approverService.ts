import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { getApproverHomeSummaryDummy, type ApproverHomeSummary } from './home-approverDummy.js';
import { getApproverHomeSummaryLive } from './home-approverServiceLive.js';
import { resolveApproverHomeDataSource } from './home-approverSource.js';

/** Arahkan beranda approver ke live atau dummy. */
export async function getApproverHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<ApproverHomeSummary> {
    const source = resolveApproverHomeDataSource(params);
    if (source === 'dummy') {
        return getApproverHomeSummaryDummy(params);
    }
    return getApproverHomeSummaryLive(knex, ctx, params);
}
