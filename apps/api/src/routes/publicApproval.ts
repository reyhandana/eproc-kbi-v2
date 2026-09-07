import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { ok, sendErrorFromException } from '../framework/apiResponse.js';
import { publicApprovalRouteRateLimitConfig } from '../plugins/registerSecurityPlugins.js';
import {
    bridgeGetPublicApprovalInfo,
    bridgeVerifyPublicOtpAndDecide,
} from '../services/eprocPublicApprovalBridge.js';

/** Keputusan approval yang diizinkan pada route publik. */
type PublicApprovalDecision = 'approve' | 'reject' | 'kembali';

const VALID_DECISIONS: readonly PublicApprovalDecision[] = ['approve', 'reject', 'kembali'];

/** Ambil request id dari query/body bila ada. */
function getReqId(req: FastifyRequest): string | null {
    const q = req.query as Record<string, string | undefined>;
    if (q._r) {
        return String(q._r);
    }
    const body = req.body;
    if (body && typeof body === 'object' && body !== null && '_r' in body) {
        const r = (body as { _r: unknown })._r;
        if (typeof r === 'string') {
            return r;
        }
    }
    return null;
}

/** Parse body keputusan publik — tanpa JWT / anti-replay dispatcher. */
function parsePublicDecideBody(body: unknown): {
    token: string;
    otp: string;
    decision: PublicApprovalDecision;
    catatan?: string | null;
    actorLabel?: string | null;
} {
    if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
        throw new Error('ERR_VALIDATE_422: body permintaan tidak valid');
    }
    const raw = body as Record<string, unknown>;
    const decision = String(raw.decision ?? '').trim() as PublicApprovalDecision;
    if (!VALID_DECISIONS.includes(decision)) {
        throw new Error('ERR_VALIDATE_422: keputusan approval tidak valid');
    }
    return {
        token: String(raw.token ?? '').trim(),
        otp: String(raw.otp ?? '').trim(),
        decision,
        catatan: raw.catatan === undefined || raw.catatan === null ? null : String(raw.catatan),
        actorLabel:
            raw.actorLabel === undefined || raw.actorLabel === null ? null : String(raw.actorLabel),
    };
}

/** GET /api/public/approval/:token — info non-sensitif tanpa JWT. */
async function publicApprovalInfoHandler(
    knex: Knex,
    env: AppEnv,
    req: FastifyRequest<{ Params: { token: string } }>,
    reply: FastifyReply,
): Promise<void> {
    const reqId = getReqId(req);
    try {
        const info = await bridgeGetPublicApprovalInfo(knex, req.params.token);
        void reply.send(ok(info, reqId));
    } catch (err) {
        sendErrorFromException(reply, err, reqId, env.apiDebug);
    }
}

/** POST /api/public/approval/decide — OTP + keputusan tanpa JWT. */
async function publicApprovalDecideHandler(
    knex: Knex,
    env: AppEnv,
    req: FastifyRequest,
    reply: FastifyReply,
): Promise<void> {
    const reqId = getReqId(req);
    try {
        const payload = parsePublicDecideBody(req.body);
        await bridgeVerifyPublicOtpAndDecide(knex, payload);
        void reply.send(ok({ ok: true }, reqId));
    } catch (err) {
        sendErrorFromException(reply, err, reqId, env.apiDebug);
    }
}

/** Route publik approval — tanpa Bearer JWT; rate limit lebih ketat dari API umum. */
export async function registerPublicApprovalRoutes(
    scope: FastifyInstance,
    knex: Knex,
    env: AppEnv,
): Promise<void> {
    const rateLimitOpts = publicApprovalRouteRateLimitConfig(env);

    scope.get(
        '/public/approval/:token',
        rateLimitOpts,
        (req, reply) =>
            publicApprovalInfoHandler(knex, env, req as FastifyRequest<{ Params: { token: string } }>, reply),
    );

    scope.post('/public/approval/decide', rateLimitOpts, (req, reply) =>
        publicApprovalDecideHandler(knex, env, req, reply),
    );
}
