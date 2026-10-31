/**
 * Facade ringkasan dashboard vendor — resolve live vs dummy.
 */

import type { Knex } from 'knex';
import type { Ctx } from '../_shared/eprocVendorService.js';
import { getVendorHomeSummaryDummy, type VendorHomeSummary } from './vendorDashboardDummy.js';
import { getVendorHomeSummaryLive } from './vendorDashboardServiceLive.js';
import { resolveVendorDashboardDataSource } from './vendorDashboardSource.js';

/** Ambil ringkasan dashboard vendor sesuai sumber data (own-data vendor yang login). */
export async function getVendorHomeSummary(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
    params: Record<string, unknown>,
    ctx: Pick<Ctx, 'userId' | 'moduleId'>,
): Promise<VendorHomeSummary> {
    const source = resolveVendorDashboardDataSource(params);
    if (source === 'dummy') {
        return getVendorHomeSummaryDummy(params);
    }
    return getVendorHomeSummaryLive(knex, tenantId, vendorId, ctx);
}
