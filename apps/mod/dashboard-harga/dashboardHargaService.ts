/** Facade live/dummy untuk empat action dashboard harga. */

import type { Knex } from 'knex';
import {
    getHargaCompareDummy,
    getHargaDetailDummy,
    getHargaOptionsDummy,
    getHargaSummaryDummy,
} from './dashboardHargaDummy.js';
import {
    getHargaCompareLive,
    getHargaDetailLive,
    getHargaOptionsLive,
    getHargaSummaryLive,
} from './dashboardHargaServiceLive.js';
import { resolveHargaDataSource } from './dashboardHargaSource.js';

/** Muat opsi filter sesuai sumber data. */
export async function getHargaOptions(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    if (resolveHargaDataSource(params) === 'dummy') return getHargaOptionsDummy();
    return getHargaOptionsLive(knex, tenantId);
}

/** Muat KPI, matriks, dan kualitas sesuai sumber data. */
export async function getHargaSummary(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    if (resolveHargaDataSource(params) === 'dummy') return getHargaSummaryDummy(params);
    return getHargaSummaryLive(knex, tenantId, params);
}

/** Muat perbandingan satu item lintas wilayah sesuai sumber data. */
export async function getHargaCompare(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    if (resolveHargaDataSource(params) === 'dummy') return getHargaCompareDummy(params);
    return getHargaCompareLive(knex, tenantId, params);
}

/** Muat detail item+wilayah sesuai sumber data. */
export async function getHargaDetail(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    if (resolveHargaDataSource(params) === 'dummy') return getHargaDetailDummy(params);
    return getHargaDetailLive(knex, tenantId, params);
}
