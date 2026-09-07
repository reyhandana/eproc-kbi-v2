/**
 * Facade sumber data dashboard-procurement (live vs dummy).
 */

import type { Knex } from 'knex';
import {
    getExecutiveDummy,
    getPendingApprovalDummy,
    getProcurementDummy,
    getUserDummy,
    getVendorDummy,
} from './dashboardDummy.js';
import {
    getExecutiveLive,
    getPendingApprovalLive,
    getProcurementLive,
    getUserLive,
    getVendorLive,
} from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Ringkasan procurement menurut sumber. */
export async function loadProcurement(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getProcurementDummy();
    return getProcurementLive(knex, tenantId, userId);
}

/** Ringkasan vendor menurut sumber. */
export async function loadVendor(
    knex: Knex,
    tenantId: string,
    vendorId: string | null,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getVendorDummy(vendorId);
    return getVendorLive(knex, tenantId, vendorId);
}

/** Ringkasan user/PIC menurut sumber. */
export async function loadUser(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getUserDummy();
    return getUserLive(knex, tenantId, userId);
}

/** Ringkasan executive menurut sumber. */
export async function loadExecutive(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getExecutiveDummy();
    return getExecutiveLive(knex, tenantId);
}

/** Pending approval menurut sumber. */
export async function loadPendingApproval(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getPendingApprovalDummy();
    return getPendingApprovalLive(knex, tenantId, userId);
}
