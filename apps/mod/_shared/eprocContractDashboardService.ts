/**
 * Facade ringkasan dashboard kontrak — live atau dummy.
 */

import type { Knex } from 'knex';
import { getContractDashboardSummaryDummy } from './eprocContractDashboardDummy.js';
import type { ContractDashboardSummary } from './eprocContractDashboardHelpers.js';
import { getContractDashboardSummaryLive } from './eprocContractDashboardServiceLive.js';
import { resolveDashboardDataSource } from './eprocContractDashboardSource.js';

/** Context pengguna untuk lingkup live. */
type DashCtx = {
    userId: string;
    user: Record<string, unknown>;
};

/** Ambil KPI portofolio sesuai sumber data. */
export async function getContractDashboardSummary(
    knex: Knex,
    ctx: DashCtx,
    params: Record<string, unknown>,
): Promise<ContractDashboardSummary> {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getContractDashboardSummaryDummy(params);
    const result = await getContractDashboardSummaryLive(knex, ctx, params);
    return { ...result, data_source: 'live', is_dummy: false };
}
