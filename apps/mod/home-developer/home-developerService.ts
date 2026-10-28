import type { Knex } from 'knex';
import { getDeveloperHomeSummaryDummy, type DeveloperHomeSummary } from './home-developerDummy.js';
import { getDeveloperHomeSummaryLive } from './home-developerServiceLive.js';
import { resolveDeveloperHomeDataSource } from './home-developerSource.js';

/** Konteks ringkas: hanya userId, tanpa tenant pengadaan. */
export type DeveloperHomeCtx = {
    userId: string;
};

/** Arahkan beranda pengembang ke live atau dummy. */
export async function getDeveloperHomeSummary(
    knex: Knex,
    ctx: DeveloperHomeCtx,
    params: Record<string, unknown>,
): Promise<DeveloperHomeSummary> {
    const source = resolveDeveloperHomeDataSource(params);
    if (source === 'dummy') {
        return getDeveloperHomeSummaryDummy(params);
    }
    return getDeveloperHomeSummaryLive(knex, ctx, params);
}
