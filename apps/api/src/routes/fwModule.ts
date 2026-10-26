import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { resolveSessionHeaderOrJwt, verifyAccessToken } from '../auth/jwt.js';
import { getBearerToken, getSessionIdHeader } from '../http/requestHeaders.js';
import { sendError, sendErrorFromException } from '../framework/apiResponse.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { assertEoMgtReadOnly } from '../middleware/eoMgtReadOnly.js';
import { enforceRbac } from '../middleware/fwRbac.js';
import { maybeLogModuleActivity } from '../services/activityLog.js';
import {
    mapPayloadErrorToDispatcher,
} from '../services/dispatcherPayload.js';
import { parseDispatcherRequestPayloadFromReq } from '../services/dispatcherMultipart.js';
import bcrypt from 'bcryptjs';
import { verifyPasswordAgainstStoredHash } from '../auth/passwordVerify.js';
import { authorize, resolveActiveGroupForRequest } from '../services/rbac.js';
import { resolveDemoImpersonation } from '../services/fwDemoMode.js';
import { resolveRequestPublicBaseUrl } from '../http/publicBaseUrl.js';
import {
    DispatcherParamsValidationError,
    validateModuleMutationParams,
} from '../validation/dispatcherMutationSchema.js';
import { loadFwNodeModule } from '../services/moduleLoader.js';
import { resolveModuleIdFromPathParam } from '../services/moduleSlug.js';

function getReqId(req: FastifyRequest): string | null {
    const q = req.query as Record<string, string | undefined>;
    if (q._r) {
        return String(q._r);
    }
    const b = req.body;
    if (b && typeof b === 'object' && b !== null && '_r' in b && typeof (b as { _r: unknown })._r === 'string') {
        return (b as { _r: string })._r;
    }

    return null;
}

export async function registerFwModuleRoutes(app: FastifyInstance, knex: Knex, env: AppEnv): Promise<void> {
    app.post('/m/:module/:option/:action', async (req, reply) => {
        const reqId = getReqId(req);
        /** Segmen path: slug opaque atau module_id (fallback). */
        const pathModule = String((req.params as { module: string }).module ?? '');
        const option = String((req.params as { option: string }).option ?? '');
        const action = String((req.params as { action: string }).action ?? '');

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

        const sessionEffective = resolveSessionHeaderOrJwt(getSessionIdHeader(req), ctx.sessionId);
        if (sessionEffective === null) {
            sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

            return;
        }

        /** Resolve slug → module_id sebelum RBAC (hak memakai module_id kanonik). */
        const moduleId = await resolveModuleIdFromPathParam(knex, pathModule);
        if (moduleId === null) {
            sendError(reply, 'ERR_MODULE_404', 'Module not found', '', reqId, 404);

            return;
        }

        /** Mode demo: JWT = actor; RBAC + ctx.userId = persona (effective). */
        const demoResolved = await resolveDemoImpersonation(knex, env, ctx.user, sessionEffective);
        const effectiveUser = demoResolved.effectiveUser;
        const userId = effectiveUser.user_id;
        const activeGroupId = await resolveActiveGroupForRequest(knex, userId, sessionEffective, {
            sessionOwnerUserId: demoResolved.actorUser.user_id,
        });
        const isAdmin = Boolean(effectiveUser.isadmin);
        const rbacScope = { activeGroupId, isAdmin };
        const rbacOk = await enforceRbac(knex, userId, moduleId, option, action, reply, reqId, rbacScope);
        if (!rbacOk) {
            return;
        }

        try {
            assertEoMgtReadOnly(activeGroupId, option, action);
        } catch (e) {
            sendErrorFromException(reply, e, reqId, env.apiDebug);

            return;
        }

        let params: Record<string, unknown>;
        try {
            params = await parseDispatcherRequestPayloadFromReq(req, env.fw);
            params = validateModuleMutationParams(option, action, params);
        } catch (e) {
            if (e instanceof DispatcherParamsValidationError) {
                sendError(reply, 'ERR_VALIDATE_422', e.message, '', reqId, 422);

                return;
            }
            sendErrorFromException(reply, mapPayloadErrorToDispatcher(e), reqId, env.apiDebug);

            return;
        }

        const handler = await loadFwNodeModule(moduleId);
        if (handler === null) {
            sendError(reply, 'ERR_MODULE_404', 'Module handler not found', `${moduleId}/${moduleId}.ts`, reqId, 404);

            return;
        }

        try {
            await maybeLogModuleActivity(knex, env, moduleId, option, action, params, effectiveUser, {
                sessionHeader: sessionEffective,
                clientIp: req.ip,
                forwardedFor: typeof req.headers['x-forwarded-for'] === 'string' ? req.headers['x-forwarded-for'] : undefined,
                userAgent: typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined,
            });
        } catch (logErr) {
            req.log.warn({ err: logErr, module: moduleId, action: `${option}_${action}` }, 'fw_log_activity skipped');
        }

        try {
            /** Password verify tetap terhadap hash akun login (actor), bukan persona. */
            const storedPw = ctx.passwordHash;
            const result = await handler.handle(knex, {
                moduleId,
                userId,
                user: effectiveUser,
                authorize: (mid, aid) => authorize(knex, userId, mid, aid, rbacScope),
                verifyPassword: (plain: string) => verifyPasswordAgainstStoredHash(plain, storedPw),
                hashPassword: (plain: string) => bcrypt.hash(plain, 10),
                publicBaseUrl: env.publicBaseUrl,
                requestPublicBaseUrl: resolveRequestPublicBaseUrl(req),
                bearerToken: bearer,
                sessionId: sessionEffective,
            }, option, action, params);
            sendFwSuccess(reply, env.fw, result, reqId);
        } catch (e) {
            req.log.error(
                {
                    err: e,
                    module: moduleId,
                    action: `${option}_${action}`,
                },
                'module dispatch error',
            );
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });
}
