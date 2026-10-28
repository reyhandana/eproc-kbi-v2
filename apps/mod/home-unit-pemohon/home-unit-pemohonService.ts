import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { getUnitPemohonHomeSummaryDummy, type UnitPemohonHomeSummary } from './home-unit-pemohonDummy.js';
import { getUnitPemohonHomeSummaryLive } from './home-unit-pemohonServiceLive.js';
import { resolveUnitPemohonHomeDataSource } from './home-unit-pemohonSource.js';

/** Arahkan beranda pemohon ke live atau dummy. */
export async function getUnitPemohonHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<UnitPemohonHomeSummary> {
    const source = resolveUnitPemohonHomeDataSource(params);
    if (source === 'dummy') {
        return getUnitPemohonHomeSummaryDummy(params);
    }
    return getUnitPemohonHomeSummaryLive(knex, ctx, params);
}
