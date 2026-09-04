/**
 * Facade ringkasan dashboard — resolve live vs dummy.
 */

import type { Knex } from 'knex';
import { getDashboardSummaryDummy, type DashboardSummary } from './dashboardDummy.js';
import { getDashboardSummaryLive } from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Ambil ringkasan dashboard sesuai sumber data. */
export async function getDashboardSummary(
  knex: Knex,
  params: Record<string, unknown>,
): Promise<DashboardSummary> {
  const source = resolveDashboardDataSource(params);
  if (source === 'dummy') {
    return getDashboardSummaryDummy(params);
  }
  const result = await getDashboardSummaryLive(knex, params);
  return { ...result, data_source: 'live', is_dummy: false };
}
