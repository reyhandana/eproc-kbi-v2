/** Facade sumber live/dummy dashboard kinerja penyedia. */

import type { Knex } from 'knex';
import {
    getKinerjaOptionsDummy,
    getKinerjaRankingDummy,
    getKinerjaSummaryDummy,
} from './dashboardKinerjaVendorDummy.js';
import {
    getKinerjaOptionsLive,
    getKinerjaRankingLive,
    getKinerjaSummaryLive,
} from './dashboardKinerjaVendorServiceLive.js';
import { resolveKinerjaDataSource } from './dashboardKinerjaVendorSource.js';

/** Muat opsi filter sesuai sumber data. */
export async function getKinerjaOptions(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    if (resolveKinerjaDataSource(params) === 'dummy') return getKinerjaOptionsDummy(params);
    return getKinerjaOptionsLive(knex, tenantId, userId, params);
}

/** Muat seluruh agregat widget sesuai sumber data. */
export async function getKinerjaSummary(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    if (resolveKinerjaDataSource(params) === 'dummy') return getKinerjaSummaryDummy(params);
    return getKinerjaSummaryLive(knex, tenantId, userId, params);
}

/** Muat peringkat penyedia berhalaman sesuai sumber data. */
export async function getKinerjaRanking(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    if (resolveKinerjaDataSource(params) === 'dummy') {
        const result = getKinerjaRankingDummy(params);
        return {
            result: result.rows,
            total: result.total,
            page: result.page,
            limit: result.limit,
            pages: result.limit > 0 ? Math.ceil(result.total / result.limit) : 0,
        };
    }
    return getKinerjaRankingLive(knex, tenantId, userId, params);
}
