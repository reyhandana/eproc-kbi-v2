import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { resolveSessionHeaderOrJwt, verifyAccessToken } from '../auth/jwt.js';
import { getBearerToken, getSessionIdHeader } from '../http/requestHeaders.js';
import { sendError } from '../framework/apiResponse.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { buildBootPayload } from '../services/boot.js';

function getReqId(req: FastifyRequest): string | null {
    const q = req.query as Record<string, string | undefined>;
    if (q._r) {
        return String(q._r);
    }

    return null;
}

export async function registerFwBootRoutes(app: FastifyInstance, knex: Knex, env: AppEnv): Promise<void> {
    const bootHandler = async (req: FastifyRequest, reply: FastifyReply): Promise<void> => {
        const reqId = getReqId(req);
        const bearer = getBearerToken(req);
        if (bearer === undefined) {
            sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

            return;
        }

        const ctx = await verifyAccessToken(knex, env, bearer);
        if (ctx === null) {
            sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

            return;
        }

        const sessionId = resolveSessionHeaderOrJwt(getSessionIdHeader(req), ctx.sessionId);
        if (sessionId === null) {
            sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

            return;
        }

        const xf = req.headers['x-forwarded-for'];
        const forwardedFor = typeof xf === 'string' ? xf : undefined;

        const payload = await buildBootPayload(knex, env, ctx.user, {
            sessionId,
            forwardedFor,
            userAgent: req.headers['user-agent'],
            clientIp: req.ip,
        });

        sendFwSuccess(reply, env.fw, payload, reqId);
    };

    /** Kontrak boot: GET. Beberapa klien mengirim POST → dukung keduanya. */
    app.get('/fw/boot', bootHandler);
    app.post('/fw/boot', bootHandler);
}
