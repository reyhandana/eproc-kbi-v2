import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { sendError, sendErrorFromException } from '../framework/apiResponse.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { resolveRequestPublicBaseUrl } from '../http/publicBaseUrl.js';
import { publicPortalRouteRateLimitConfig } from '../plugins/registerSecurityPlugins.js';
import { isSafeFwModuleId, loadFwNodeModule } from '../services/moduleLoader.js';

/**
 * Dispatcher publik terpusat.
 *
 * `GET|POST /api/p/{module_id}/{option}/{action}` memuat `apps/mod/{module_id}/{module_id}.ts`
 * lalu memanggil `public()` — bukan `handle()`. Tanpa JWT. Respons JSON polos
 * (tidak mengikuti FW_ENCRYPT) supaya klien lain dan aplikasi mobile bisa membaca.
 * Action yang tidak terdaftar di method `public` modul ditolak.
 */

/** Kunci amplop yang bukan parameter bisnis. */
const ENVELOPE_KEYS = new Set(['_t', '_r', '_v', '_e', 'payload']);

/** Request id dari query atau body, untuk echo respons. */
function getReqId(req: FastifyRequest): string | null {
    const q = req.query as Record<string, unknown>;
    if (typeof q._r === 'string' && q._r !== '') {
        return q._r;
    }
    const body = req.body;
    if (body && typeof body === 'object' && !Array.isArray(body) && typeof (body as { _r?: unknown })._r === 'string') {
        return (body as { _r: string })._r;
    }
    return null;
}

/** Salin objek query/body menjadi parameter, tanpa amplop. */
function readBag(value: unknown): Record<string, unknown> {
    if (value === null || value === undefined || typeof value !== 'object' || Array.isArray(value)) {
        return {};
    }
    const out: Record<string, unknown> = {};
    for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
        if (ENVELOPE_KEYS.has(key)) {
            continue;
        }
        out[key] = Array.isArray(raw) ? raw[0] : raw;
    }
    return out;
}

/** Parameter bisnis: query ditimpa body pada POST. */
function readParams(req: FastifyRequest): Record<string, unknown> {
    return { ...readBag(req.query), ...readBag(req.body) };
}

/** Satu permintaan publik. Modul tanpa method `public` tidak dilayani. */
async function publicModuleHandler(
    knex: Knex,
    env: AppEnv,
    req: FastifyRequest<{ Params: { module: string; option: string; action: string } }>,
    reply: FastifyReply,
): Promise<void> {
    const reqId = getReqId(req);
    const moduleId = String(req.params.module ?? '');
    const option = String(req.params.option ?? '');
    const action = String(req.params.action ?? '');

    if (!isSafeFwModuleId(moduleId) || option === '' || action === '') {
        sendError(reply, 'ERR_MODULE_404', 'Modul tidak ditemukan.', '', reqId, 404);
        return;
    }

    const handler = await loadFwNodeModule(moduleId);
    if (handler === null || typeof handler.public !== 'function') {
        sendError(reply, 'ERR_ACTION_404', 'Permintaan tidak dikenali.', '', reqId, 404);
        return;
    }

    try {
        const result = await handler.public(
            knex,
            {
                moduleId,
                requestPublicBaseUrl: resolveRequestPublicBaseUrl(req),
                clientIp: req.ip,
            },
            option,
            action,
            readParams(req),
        );
        // JSON polos: portal publik dibaca juga oleh aplikasi di luar Vue ini.
        sendFwSuccess(reply, { ...env.fw, encrypt: false }, result, reqId);
    } catch (err) {
        sendErrorFromException(reply, err, reqId, env.apiDebug);
    }
}

/** Daftarkan dispatcher publik di scope `/api`. */
export async function registerPublicModuleRoutes(
    scope: FastifyInstance,
    knex: Knex,
    env: AppEnv,
): Promise<void> {
    const rateLimitOpts = publicPortalRouteRateLimitConfig(env);
    const handler = (
        req: FastifyRequest<{ Params: { module: string; option: string; action: string } }>,
        reply: FastifyReply,
    ) => publicModuleHandler(knex, env, req, reply);

    scope.get('/p/:module/:option/:action', rateLimitOpts, handler);
    scope.post('/p/:module/:option/:action', rateLimitOpts, handler);
}
