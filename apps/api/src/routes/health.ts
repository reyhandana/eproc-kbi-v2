import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../config/env.js';
import { getKnex } from '../db/knex.js';
import { ok } from '../framework/apiResponse.js';
import { getRealtimeHub } from '../services/realtime/realtimeHub.js';
import { assertHealthAccess } from '../utils/healthAccess.js';

/** Status HTTP health — 503 bila dependency DB tidak siap (orchestrator / LB). */
export function healthHttpStatus(dbOk: boolean): number {
    return dbOk ? 200 : 503;
}

/** Body `result` health check — selaras kontrak ApiResponse. */
export function buildHealthResult(dbOk: boolean, env: AppEnv): Record<string, unknown> {
    const payload: Record<string, unknown> = {
        status: dbOk ? 'ready' : 'unavailable',
        db: dbOk ? 'up' : 'down',
    };

    if (env.health.publicAccess || env.nodeEnv !== 'production') {
        payload.version = env.fw.version;
        payload.realtime = env.realtime?.enabled ?? false;
    }

    if (env.realtime?.enabled === true) {
        payload.realtime_connections = getRealtimeHub().totalConnections();
    }

    return payload;
}

async function healthHandler(env: AppEnv, request: FastifyRequest, reply: FastifyReply): Promise<void> {
    if (!assertHealthAccess(request, reply, env.health)) {
        return;
    }

    let dbOk = false;
    try {
        await getKnex().raw('select 1');
        dbOk = true;
    } catch {
        dbOk = false;
    }

    const payload = buildHealthResult(dbOk, env);
    void reply.status(healthHttpStatus(dbOk)).send(ok(payload, null));
}

export async function registerHealthRoutes(app: FastifyInstance, env: AppEnv): Promise<void> {
    /** Tanpa spasi di akhir — ini yang benar. */
    app.get('/health', (req, reply) => healthHandler(env, req, reply));
    /**
     * Beberapa klien/browser menyisipkan spasi di akhir URL (`/health%20`).
     * find-my-way memperlakukan itu sebagai path lain → 404 tanpa route ini.
     */
    app.get('/health ', (req, reply) => healthHandler(env, req, reply));
}
