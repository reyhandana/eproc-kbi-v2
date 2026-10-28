import type { Knex } from 'knex';
import { getAdminHomeSummaryDummy, type AdminHomeSummary } from './home-adminDummy.js';
import { getAdminHomeSummaryLive } from './home-adminServiceLive.js';
import { resolveAdminHomeDataSource } from './home-adminSource.js';

/** Konteks ringkas: hanya userId, tanpa tenant pengadaan. */
export type AdminHomeCtx = {
    userId: string;
};

/** Arahkan beranda admin ke live atau dummy. */
export async function getAdminHomeSummary(
    knex: Knex,
    ctx: AdminHomeCtx,
    params: Record<string, unknown>,
): Promise<AdminHomeSummary> {
    const source = resolveAdminHomeDataSource(params);
    if (source === 'dummy') {
        return getAdminHomeSummaryDummy(params);
    }
    return getAdminHomeSummaryLive(knex, ctx, params);
}
