/**
 * Facade sumber data dashboard-eksekutif (live vs dummy).
 */

import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import {
    getEksekutifDummy,
    getListAktifDummy,
    getListBelumDummy,
    getOptionsDummy,
} from './dashboardDummy.js';
import {
    getEksekutifLive,
    getListAktifLive,
    getListBelumLive,
    getOptionsLive,
} from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Pilih live atau dummy untuk ringkasan. */
export async function getEksekutifSummary(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    if (resolveDashboardDataSource(params) === 'dummy') return getEksekutifDummy(params);
    return getEksekutifLive(knex, tenantId, params);
}

/** Pilih live atau dummy untuk opsi filter. */
export async function getEksekutifOptions(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    if (resolveDashboardDataSource(params) === 'dummy') return getOptionsDummy(params);
    return getOptionsLive(knex, tenantId, params);
}

/** Daftar pengadaan aktif berhalaman. */
export async function getListAktif(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    if (resolveDashboardDataSource(params) === 'dummy') {
        const data = getListAktifDummy(params);
        return listResponse(data.rows, data.total, data.page, data.limit);
    }
    return getListAktifLive(knex, tenantId, params);
}

/** Daftar penetapan belum berkontrak berhalaman. */
export async function getListBelumKontrak(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    if (resolveDashboardDataSource(params) === 'dummy') {
        const data = getListBelumDummy(params);
        return listResponse(data.rows, data.total, data.page, data.limit);
    }
    return getListBelumLive(knex, tenantId, params);
}
