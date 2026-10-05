/**
 * Facade ringkasan dashboard vendor — resolve live vs dummy.
 */

import type { Knex } from 'knex';
import { getDashboardVendorSummaryDummy, type VendorDashboardSummary } from './dashboardVendorDummy.js';
import { getDashboardVendorSummaryLive } from './dashboardVendorServiceLive.js';
import { resolveDashboardVendorDataSource } from './dashboardVendorSource.js';

/** Ambil ringkasan dashboard vendor sesuai sumber data (own-data vendor yang login). */
export async function getDashboardVendorSummary(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
    params: Record<string, unknown>,
): Promise<VendorDashboardSummary> {
    const source = resolveDashboardVendorDataSource(params);
    if (source === 'dummy') {
        return getDashboardVendorSummaryDummy(params);
    }
    return getDashboardVendorSummaryLive(knex, tenantId, vendorId);
}
