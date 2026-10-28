import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import {
    getApproverPengadaanHomeSummaryDummy,
    type ApproverPengadaanHomeSummary,
} from './home-approver-pengadaanDummy.js';
import { getApproverPengadaanHomeSummaryLive } from './home-approver-pengadaanServiceLive.js';
import { resolveApproverPengadaanHomeDataSource } from './home-approver-pengadaanSource.js';

/** Arahkan beranda approver pengadaan ke live atau dummy. */
export async function getApproverPengadaanHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<ApproverPengadaanHomeSummary> {
    const source = resolveApproverPengadaanHomeDataSource(params);
    if (source === 'dummy') {
        return getApproverPengadaanHomeSummaryDummy(params);
    }
    return getApproverPengadaanHomeSummaryLive(knex, ctx, params);
}
