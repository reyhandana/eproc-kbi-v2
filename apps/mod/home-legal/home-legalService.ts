import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { getLegalHomeSummaryDummy, type LegalHomeSummary } from './home-legalDummy.js';
import { getLegalHomeSummaryLive } from './home-legalServiceLive.js';
import { resolveLegalHomeDataSource } from './home-legalSource.js';

/** Arahkan beranda legal ke live atau dummy. */
export async function getLegalHomeSummary(
    knex: Knex,
    ctx: EprocCtx,
    params: Record<string, unknown>,
): Promise<LegalHomeSummary> {
    const source = resolveLegalHomeDataSource(params);
    if (source === 'dummy') {
        return getLegalHomeSummaryDummy(params);
    }
    return getLegalHomeSummaryLive(knex, ctx, params);
}
