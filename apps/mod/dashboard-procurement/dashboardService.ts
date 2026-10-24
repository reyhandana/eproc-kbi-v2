/**
 * Facade sumber data dashboard-procurement (live vs dummy).
 */

import type { Knex } from 'knex';
import {
    getPendingApprovalDummy,
    getTenderListDummy,
    getTenderOptionsDummy,
    getTenderSummaryDummy,
} from './dashboardDummy.js';
import {
    getPendingApprovalLive,
    getTenderListLive,
    getTenderOptionsLive,
    getTenderSummaryLive,
} from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Ringkasan tender menurut sumber live atau demo. */
export async function loadTenderSummary(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getTenderSummaryDummy(params);
    return getTenderSummaryLive(knex, tenantId, userId, params);
}

/** Alias kompatibilitas satu rilis untuk action dash.procurement. */
export const loadProcurement = loadTenderSummary;

/** Daftar monitoring tender menurut sumber live atau demo. */
export async function loadTenderList(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getTenderListDummy(params);
    const result = await getTenderListLive(knex, tenantId, userId, params);
    return { ...result, data_source: 'live' as const, is_dummy: false as const };
}

/** Opsi filter tender menurut sumber live atau demo. */
export async function loadTenderOptions(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') return getTenderOptionsDummy();
    return getTenderOptionsLive(knex, tenantId, params);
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
