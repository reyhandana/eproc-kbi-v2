import type { Knex } from 'knex';
import type { MaintenanceConfig } from '../config/env.js';
import { pruneExpiredRefreshTokens } from '../auth/refreshToken.js';

export type MaintenanceCleanupResult = {
    sessionsDeleted: number;
    logsDeleted: number;
    refreshTokensDeleted: number;
};

/** Hapus sesi logout lama dan log aktivitas melewati retensi. */
export async function runMaintenanceCleanup(
    knex: Knex,
    cfg: MaintenanceConfig,
): Promise<MaintenanceCleanupResult> {
    const sessionCutoff = new Date(Date.now() - cfg.sessionRetentionDays * 86400 * 1000);
    const logCutoff = new Date(Date.now() - cfg.logActivityRetentionDays * 86400 * 1000);

    let sessionsDeleted = 0;
    if (cfg.sessionRetentionDays > 0) {
        sessionsDeleted = await knex('fw_sessions')
            .whereNotNull('time_logout')
            .where('time_logout', '<', sessionCutoff)
            .del();
    }

    let logsDeleted = 0;
    if (cfg.logActivityRetentionDays > 0) {
        logsDeleted = await knex('fw_log_activity').where('date', '<', logCutoff).del();
    }

    const refreshTokensDeleted = await pruneExpiredRefreshTokens(knex);

    return { sessionsDeleted, logsDeleted, refreshTokensDeleted };
}

/** Jalankan pembersihan terjadwal (interval dari env). */
export function startMaintenanceScheduler(
    knex: Knex,
    cfg: MaintenanceConfig,
    log: { info: (obj: unknown, msg?: string) => void; error: (obj: unknown, msg?: string) => void },
): void {
    if (!cfg.enabled) {
        return;
    }

    const intervalMs = Math.max(1, cfg.intervalHours) * 3600 * 1000;

    const tick = (): void => {
        void runMaintenanceCleanup(knex, cfg)
            .then((r) => {
                if (r.sessionsDeleted > 0 || r.logsDeleted > 0 || r.refreshTokensDeleted > 0) {
                    log.info(r, 'maintenance cleanup selesai');
                }
            })
            .catch((err: unknown) => {
                log.error({ err }, 'maintenance cleanup gagal');
            });
    };

    setTimeout(tick, 60_000);
    setInterval(tick, intervalMs);
}
