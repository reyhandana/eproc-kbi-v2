import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import process from 'node:process';

/** Cari `apps/api/.env` dari `src/` (dev) atau `artifact/api/` (PM2 production). */
function resolveApiEnvPath(): string | null {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const candidates = [
        path.resolve(here, '../.env'),
        path.resolve(here, '../../apps/api/.env'),
        path.resolve(process.cwd(), '.env'),
    ];
    return candidates.find((p) => existsSync(p)) ?? null;
}

/** Muat env API; path artifact tidak sama dengan folder sumber. */
const apiEnvPath = resolveApiEnvPath();
if (apiEnvPath) {
    loadDotenv({ path: apiEnvPath, override: true });
}
import { loadEnv } from './config/env.js';
import { buildApp } from './app.js';
import { verifyModuleDistAtStartup } from './services/verifyModuleDist.js';
import { startMaintenanceScheduler } from './services/maintenanceCleanup.js';
import { destroyKnex, getKnex, setKnexFromEnv } from './db/knex.js';

async function main(): Promise<void> {
    verifyModuleDistAtStartup();

    const env = loadEnv();
    if (env.nodeEnv === 'production' && !env.securityHeaders.csp.enabled) {
        console.warn(
            '[fw] FW_CSP_ENABLED belum aktif di production — aktifkan setelah uji SPA (lihat apps/api/.env.production.example).',
        );
    }
    setKnexFromEnv(env);

    const app = await buildApp(env);
    if (env.realtime.enabled) {
        app.log.info(
            { sse: env.realtime.sseEnabled, ws: env.realtime.wsEnabled },
            '[fw] Realtime enabled',
        );
    } else {
        app.log.info('[fw] Realtime disabled (FW_REALTIME_ENABLED=false)');
    }
    startMaintenanceScheduler(getKnex(), env.maintenance, app.log);

    await app.listen({
        host: env.host,
        port: env.port,
    });

    console.error(`[fw-integra-server] listening on http://${env.host}:${env.port}`);

    const shutdown = async (): Promise<void> => {
        await app.close();
        await destroyKnex();
        process.exit(0);
    };

    process.on('SIGINT', () => {
        void shutdown();
    });
    process.on('SIGTERM', () => {
        void shutdown();
    });
}

main().catch((err: unknown) => {
    console.error(err);
    process.exit(1);
});
