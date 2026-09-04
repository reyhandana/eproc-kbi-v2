import type { Knex } from 'knex';
import { getDashboardSummaryDummy } from './dashboardDummy.js';
import type { DashboardSummary } from './dashboardModel.js';
import { getDashboardSummaryLive } from './dashboardServiceLive.js';
import { resolveDashboardDataSource } from './dashboardSource.js';

/** Arahkan permintaan dashboard ke sumber live atau demo yang diizinkan. */
export async function getDashboardSummary(
    knex: Knex,
    userId: string,
    params: Record<string, unknown>,
): Promise<DashboardSummary> {
    /** Sumber efektif setelah guard environment dijalankan. */
    const source = resolveDashboardDataSource(params);
    if (source === 'dummy') {
        /** Profil asli tetap dipakai agar panel welcome relevan dalam mode demo. */
        const user = await knex('fw_users')
            .where({ user_id: userId })
            .select('user_id', 'username', 'nama', 'avatar', 'last_login')
            .first();

        return getDashboardSummaryDummy({ ...params, user: user ?? {} });
    }

    return getDashboardSummaryLive(knex, userId, params);
}
