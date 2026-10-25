/**
 * Facade dashboard populasi penyedia — memilih live atau dummy.
 */

import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import { listVendorDummy, getPopulasiSummaryDummy } from './dashboardVendorDummy.js';
import { getPopulasiSummaryLive, listVendorLive, opsiFilter } from './dashboardVendorServiceLive.js';
import { resolveDashboardVendorDataSource } from './dashboardVendorSource.js';

/** Opsi status dashboard yang stabil lintas live dan dummy. */
const STATUS_OPTIONS = ['draft', 'pending', 'active', 'rejected', 'blacklisted', 'deactivated'];
/** Opsi klasifikasi hasil normalisasi dashboard. */
const KLASIFIKASI_OPTIONS = ['Kecil', 'Menengah', 'Besar', 'Lainnya'];
/** Opsi tipe penyedia sesuai skema domain. */
const TIPE_OPTIONS = ['badan', 'perorangan'];

/** Opsi filter tahun dan provinsi. */
export async function getPopulasiOptions(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const source = resolveDashboardVendorDataSource(params);
    if (source === 'dummy') {
        const demo = getPopulasiSummaryDummy(params);
        return {
            provinsi: demo.opsi.provinsi,
            tahun: demo.opsi.tahun,
            status: STATUS_OPTIONS,
            klasifikasi: KLASIFIKASI_OPTIONS,
            tipe: TIPE_OPTIONS,
            data_source: 'dummy',
            is_dummy: true,
        };
    }
    const opsi = await opsiFilter(knex, tenantId);
    return {
        ...opsi,
        status: STATUS_OPTIONS,
        klasifikasi: KLASIFIKASI_OPTIONS,
        tipe: TIPE_OPTIONS,
        data_source: 'live' as const,
        is_dummy: false,
    };
}

/** KPI, chart, dan daftar pendek populasi. */
export async function getPopulasiSummary(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const source = resolveDashboardVendorDataSource(params);
    if (source === 'dummy') return getPopulasiSummaryDummy(params);
    return getPopulasiSummaryLive(knex, tenantId, params);
}

/** Tabel penyedia berhalaman. */
export async function listPopulasiVendor(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const source = resolveDashboardVendorDataSource(params);
    const data = source === 'dummy' ? listVendorDummy(params) : await listVendorLive(knex, tenantId, params);
    return {
        ...listResponse(data.rows, data.total, data.page, data.limit),
        data_source: source,
        is_dummy: source === 'dummy',
    };
}
