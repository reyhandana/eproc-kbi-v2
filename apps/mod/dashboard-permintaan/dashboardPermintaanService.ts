/** Facade sumber live/dummy dashboard permintaan. */

import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import {
    getPermintaanListDummy,
    getPermintaanOptionsDummy,
    getPermintaanSummaryDummy,
} from './dashboardPermintaanDummy.js';
import {
    getPermintaanListLive,
    getPermintaanOptionsLive,
    getPermintaanSummaryLive,
    resolvePermintaanScope,
} from './dashboardPermintaanServiceLive.js';
import { resolvePermintaanDataSource } from './dashboardPermintaanSource.js';

/** Muat opsi filter sesuai sumber data. */
export async function getPermintaanOptions(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    if (resolvePermintaanDataSource(params) === 'dummy') return getPermintaanOptionsDummy(params);
    const scope = await resolvePermintaanScope(knex, tenantId, userId);
    return getPermintaanOptionsLive(knex, tenantId, scope, params);
}

/** Muat seluruh agregat widget sesuai sumber data. */
export async function getPermintaanSummary(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    if (resolvePermintaanDataSource(params) === 'dummy') return getPermintaanSummaryDummy(params);
    const scope = await resolvePermintaanScope(knex, tenantId, userId);
    return getPermintaanSummaryLive(knex, tenantId, scope, params);
}

/** Muat daftar monitoring berhalaman sesuai sumber data. */
export async function getPermintaanMonitoring(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    if (resolvePermintaanDataSource(params) === 'dummy') {
        const result = getPermintaanListDummy(params);
        return listResponse(result.rows, result.total, result.page, result.limit);
    }
    const scope = await resolvePermintaanScope(knex, tenantId, userId);
    return getPermintaanListLive(knex, tenantId, scope, params);
}
