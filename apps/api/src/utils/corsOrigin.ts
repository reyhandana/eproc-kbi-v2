import type { CorsConfig } from '../config/securityConfig.js';
import { isLocalhostCorsOrigin } from '../config/securityConfig.js';

/** Resolver origin untuk @fastify/cors — daftar env + localhost dev. */
export function buildCorsOriginDelegate(cfg: CorsConfig): (origin: string | undefined, cb: (err: Error | null, allow: boolean) => void) => void {
    return (origin, cb) => {
        if (origin === undefined || origin === '') {
            cb(null, true);
            return;
        }

        if (cfg.reflectAll) {
            cb(null, true);
            return;
        }

        if (cfg.origins.includes(origin)) {
            cb(null, true);
            return;
        }

        if (cfg.allowLocalhostDev && isLocalhostCorsOrigin(origin)) {
            cb(null, true);
            return;
        }

        cb(new Error('Origin tidak diizinkan oleh CORS'), false);
    };
}
