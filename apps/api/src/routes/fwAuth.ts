import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { AppEnv } from '../config/env.js';
import { applyProfilePatch, loadFwUser } from '../auth/applyProfilePatch.js';
import { detectImageMime, extensionForMime, MAX_AVATAR_BYTES } from '../auth/imageMime.js';
import { generateLoginCaptcha, validateLoginCaptchaWithKey } from '../auth/loginCaptcha.js';
import { validateProfileBody } from '../auth/profileValidation.js';
import { loginRouteRateLimitConfig, captchaRouteRateLimitConfig } from '../plugins/registerSecurityPlugins.js';
import { validateLoginCredentials } from '../validation/loginSchema.js';
import {
    resolveSessionHeaderOrJwt,
    revokeJwtByJti,
    signAccessToken,
    verifyAccessToken,
    verifyJwtForLogout,
    type JwtAuthContext,
} from '../auth/jwt.js';
import { FW_USER_PUBLIC_COLUMNS, type FwUserPublicRow } from '../auth/fwUserColumns.js';
import { serializeUserForApi } from '../auth/sanctum.js';
import { getBearerToken, getSessionIdHeader } from '../http/requestHeaders.js';
import { sendError, sendErrorFromException } from '../framework/apiResponse.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { buildBootPayload } from '../services/boot.js';
import {
    assertDemoModeEnabled,
    resolveDemoImpersonation,
    startDemoImpersonation,
    stopDemoImpersonation,
} from '../services/fwDemoMode.js';
import { getRealtimeHub } from '../services/realtime/realtimeHub.js';
import {
    listUserGroups,
    resolveDefaultSessionGroupId,
    SESSION_GROUP_ALL,
    userBelongsToGroup,
} from '../services/rbac.js';
import { PayloadError, assertPlainRequestReplay, decryptCipherBase64, checkReplay } from '../services/payload.js';
import {
    auditLoginFailure,
    clearLoginAttempts,
    isLoginLocked,
    loadLoginSecurityConfig,
    recordLoginFailure,
    verifyLoginPasswordTimingSafe,
} from '../services/loginSecurity.js';
import { randomBytes, randomUUID } from 'node:crypto';
import {
    clearRefreshTokenCookie,
    getRefreshTokenFromRequest,
    setRefreshTokenCookie,
} from '../auth/authCookies.js';
import {
    issueRefreshToken,
    revokeRefreshTokensForSession,
    rotateRefreshToken,
} from '../auth/refreshToken.js';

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

function newSessionId(): string {
    return randomUUID().replace(/-/g, '');
}

export async function parseLoginPayload(req: FastifyRequest, env: AppEnv): Promise<Record<string, unknown>> {
    const body = req.body;
    if (body === null || body === undefined) {
        return {};
    }
    if (typeof body !== 'object' || body === null) {
        return {};
    }
    const raw = body as Record<string, unknown>;

    if (!env.fw.encrypt) {
        assertPlainRequestReplay(raw, env.fw);
        return raw;
    }

    if (Number(raw._e) !== 1) {
        throw new Error('ERR_VALIDATE_422: Body login wajib dienkripsi.');
    }

    const ts = Number(raw._t);
    checkReplay(ts, env.fw);
    const cipher = String(raw.payload ?? '');
    const plain = decryptCipherBase64(cipher, env.fw);

    return { ...raw, ...plain };
}

async function requireJwtBearer(
    req: FastifyRequest,
    reply: FastifyReply,
    knex: Knex,
    env: AppEnv,
    reqId: string | null,
): Promise<JwtAuthContext | null> {
    const bearer = getBearerToken(req);
    if (bearer === undefined) {
        sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

        return null;
    }

    const ctx = await verifyAccessToken(knex, env, bearer);
    if (ctx === null) {
        sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

        return null;
    }

    return ctx;
}

export async function registerFwAuthRoutes(app: FastifyInstance, knex: Knex, env: AppEnv): Promise<void> {
    app.get('/auth/login-captcha', { ...captchaRouteRateLimitConfig(env) }, async (req, reply) => {
        const reqId = getReqId(req);
        if (!env.fw.loginCaptchaEnabled) {
            sendFwSuccess(reply, env.fw, { enabled: false }, reqId);

            return;
        }
        const appKey = env.appKey;
        if (appKey === null) {
            sendError(reply, 'ERR_RUNTIME_500', 'APP_KEY tidak disetel (wajib untuk captcha).', '', reqId, 500);

            return;
        }
        sendFwSuccess(reply, env.fw, generateLoginCaptcha(env.fw, appKey), reqId);
    });

    app.post('/auth/login', { ...loginRouteRateLimitConfig(env) }, async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const merged = await parseLoginPayload(req, env);

            if (env.fw.loginCaptchaEnabled) {
                const appKey = env.appKey;
                if (appKey === null) {
                    sendError(reply, 'ERR_RUNTIME_500', 'APP_KEY tidak disetel (wajib untuk captcha).', '', reqId, 500);

                    return;
                }

                const ct = merged.captcha_token;
                const ca = merged.captcha_answer;
                if (typeof ct !== 'string' || ct === '') {
                    sendError(
                        reply,
                        'ERR_VALIDATE_422',
                        'Captcha belum dimuat. Muat ulang halaman login.',
                        '',
                        reqId,
                        422,
                    );

                    return;
                }
                if (ca === undefined || ca === null || (typeof ca === 'string' && ca.trim() === '')) {
                    sendError(reply, 'ERR_VALIDATE_422', 'Isi jawaban captcha.', '', reqId, 422);

                    return;
                }

                const captchaErr = validateLoginCaptchaWithKey(appKey, ct, ca);
                if (captchaErr !== null) {
                    sendError(reply, 'ERR_VALIDATE_422', captchaErr, '', reqId, 422);

                    return;
                }
            }

            const cred = validateLoginCredentials(merged);
            if (!cred.ok) {
                sendError(reply, 'ERR_VALIDATE_422', cred.message, '', reqId, 422);

                return;
            }
            const { username, password } = cred.data;
            const clientIp = req.ip;
            const userAgent = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
            const lockCfg = loadLoginSecurityConfig();
            const lock = isLoginLocked(username, clientIp, lockCfg);
            if (lock.locked) {
                sendError(
                    reply,
                    'ERR_AUTH_401',
                    'Terlalu banyak percobaan login. Coba lagi nanti.',
                    lock.retryAfterSec !== undefined ? `retry_after_sec=${String(lock.retryAfterSec)}` : '',
                    reqId,
                    401,
                );

                return;
            }

            const userRow = (await knex('fw_users')
                .where({ username, active: 1 })
                .select([...FW_USER_PUBLIC_COLUMNS, 'password'])
                .first()) as (FwUserPublicRow & { password?: unknown }) | undefined;

            const storedHash =
                userRow !== undefined
                    ? typeof userRow.password === 'string'
                        ? userRow.password
                        : String(userRow.password ?? '')
                    : null;

            const okPass = await verifyLoginPasswordTimingSafe(password, storedHash);
            if (userRow === undefined || !okPass) {
                recordLoginFailure(username, clientIp, lockCfg);
                await auditLoginFailure(knex, {
                    username,
                    ip: clientIp,
                    userAgent,
                    reason: userRow === undefined ? 'unknown_user' : 'bad_password',
                });
                sendError(reply, 'ERR_AUTH_401', 'Invalid credentials', '', reqId, 401);

                return;
            }

            clearLoginAttempts(username, clientIp);

            const { password: _pw, ...user } = userRow;

            await knex('fw_users').where({ user_id: user.user_id }).update({
                last_login: knex.fn.now(),
            });

            const sessionId = newSessionId();
            const membership = await knex('fw_group_has_users')
                .where('user_id', user.user_id)
                .orderBy('group_id')
                .select('group_id');
            const groupIds = membership.map((r) => String((r as { group_id: string }).group_id));
            const groupId = resolveDefaultSessionGroupId(groupIds);

            await knex('fw_sessions').insert({
                session_id: sessionId,
                user_id: user.user_id,
                group_id: groupId,
                ip_address: req.ip,
                user_agent: req.headers['user-agent'] ?? '',
                time_login: knex.fn.now(),
                kode_client: env.fw.kodeClient,
            });

            const { token: jwtToken } = await signAccessToken(env, user, sessionId);
            const refresh = await issueRefreshToken(knex, env, user.user_id, sessionId);

            setRefreshTokenCookie(reply, env, refresh.plain);

            const loginResult: Record<string, unknown> = {
                token: jwtToken,
                session_id: sessionId,
                user: serializeUserForApi(user),
            };
            if (!env.authCookie.refreshHttpOnly) {
                loginResult.refresh_token = refresh.plain;
            }

            sendFwSuccess(reply, env.fw, loginResult, reqId);
        } catch (e) {
            if (e instanceof PayloadError) {
                const code = e.code;
                const status = code === 'ERR_REPLAY_400' || code === 'ERR_DECRYPT_400' ? 400 : 500;
                sendError(reply, code, e.message === code ? '' : e.message, '', reqId, status);

                return;
            }
            if (e instanceof Error && e.message.startsWith('ERR_VALIDATE_422')) {
                sendError(reply, 'ERR_VALIDATE_422', e.message.replace(/^ERR_VALIDATE_422:\s*/i, ''), '', reqId, 422);

                return;
            }
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });

    app.post('/auth/logout', async (req, reply) => {
        const reqId = getReqId(req);
        const bearer = getBearerToken(req);
        if (bearer === undefined) {
            sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

            return;
        }

        const parsed = await verifyJwtForLogout(env, bearer);
        if (parsed === null) {
            sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

            return;
        }

        const revokedRow = await knex('fw_jwt_revoked_jti').where({ jti: parsed.jti }).first();
        if (revokedRow === undefined) {
            await revokeJwtByJti(knex, parsed.jti, new Date(parsed.expSec * 1000));
        }

        await knex('fw_sessions')
            .where({ session_id: parsed.sid, user_id: parsed.sub })
            .whereNull('time_logout')
            .update({
                time_logout: knex.fn.now(),
                logout_status: 'logout',
            });

        await revokeRefreshTokensForSession(knex, parsed.sub, parsed.sid);
        clearRefreshTokenCookie(reply, env);

        /** Putuskan paksa koneksi SSE/WS sesi ini agar tak terus menerima push setelah logout. */
        if (env.realtime.enabled) {
            getRealtimeHub().disconnect({ sessionId: parsed.sid });
        }

        sendFwSuccess(reply, env.fw, null, reqId, { message: 'Logged out' });
    });

    app.post('/auth/refresh', async (req, reply) => {
        const reqId = getReqId(req);
        const refreshPlain = getRefreshTokenFromRequest(req, env);
        if (refreshPlain === undefined) {
            sendError(reply, 'ERR_AUTH_401', 'Sesi tidak valid.', '', reqId, 401);

            return;
        }

        const rotated = await rotateRefreshToken(knex, env, refreshPlain);
        if (rotated === null) {
            clearRefreshTokenCookie(reply, env);
            sendError(reply, 'ERR_AUTH_401', 'Sesi tidak valid.', '', reqId, 401);

            return;
        }

        const userRow = (await knex('fw_users')
            .where({ user_id: rotated.row.user_id, active: 1 })
            .select([...FW_USER_PUBLIC_COLUMNS])
            .first()) as FwUserPublicRow | undefined;
        if (userRow === undefined) {
            clearRefreshTokenCookie(reply, env);
            sendError(reply, 'ERR_AUTH_401', 'Sesi tidak valid.', '', reqId, 401);

            return;
        }

        const sess = await knex('fw_sessions')
            .where({ session_id: rotated.row.session_id, user_id: rotated.row.user_id })
            .whereNull('time_logout')
            .first();
        if (sess === undefined) {
            clearRefreshTokenCookie(reply, env);
            sendError(reply, 'ERR_AUTH_401', 'Sesi tidak valid.', '', reqId, 401);

            return;
        }

        const { token: jwtToken } = await signAccessToken(env, userRow, rotated.row.session_id);
        setRefreshTokenCookie(reply, env, rotated.issued.plain);

        const refreshResult: Record<string, unknown> = {
            token: jwtToken,
            session_id: rotated.row.session_id,
            user: serializeUserForApi(userRow),
        };
        if (!env.authCookie.refreshHttpOnly) {
            refreshResult.refresh_token = rotated.issued.plain;
        }

        sendFwSuccess(reply, env.fw, refreshResult, reqId);
    });

    app.post('/auth/switch-group', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const lookup = await requireJwtBearer(req, reply, knex, env, reqId);
            if (lookup === null) {
                return;
            }

            const bodyRaw = req.body;
            const body = bodyRaw && typeof bodyRaw === 'object' ? (bodyRaw as Record<string, unknown>) : {};
            const groupId = typeof body.group_id === 'string' ? body.group_id.trim() : '';
            if (groupId === '') {
                sendError(reply, 'ERR_VALIDATE_422', 'group_id wajib diisi.', '', reqId, 422);

                return;
            }

            const sessionEffective = resolveSessionHeaderOrJwt(getSessionIdHeader(req), lookup.sessionId);
            if (sessionEffective === null) {
                sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

                return;
            }

            /** Membership dicek terhadap user efektif (persona bila demo impersonating). */
            const demoResolved = await resolveDemoImpersonation(knex, env, lookup.user, sessionEffective);
            const effectiveUserId = demoResolved.effectiveUser.user_id;

            if (groupId === SESSION_GROUP_ALL) {
                const groups = await listUserGroups(knex, effectiveUserId);
                if (groups.length < 2) {
                    sendError(
                        reply,
                        'ERR_VALIDATE_422',
                        'Mode Semua hanya untuk akun dengan lebih dari satu grup.',
                        '',
                        reqId,
                        422,
                    );

                    return;
                }
            } else {
                const okMember = await userBelongsToGroup(knex, effectiveUserId, groupId);
                if (!okMember) {
                    sendError(reply, 'ERR_RBAC_403', 'Grup tidak valid untuk akun ini.', '', reqId, 403);

                    return;
                }
            }

            const updated = await knex('fw_sessions')
                .where({ session_id: sessionEffective, user_id: lookup.user.user_id })
                .whereNull('time_logout')
                .update({
                    group_id: groupId,
                    time_updated: knex.fn.now(),
                });
            if (updated === 0) {
                sendError(reply, 'ERR_AUTH_401', 'Sesi tidak ditemukan.', '', reqId, 401);

                return;
            }

            const xf = req.headers['x-forwarded-for'];
            const forwardedFor = typeof xf === 'string' ? xf : undefined;

            const payload = await buildBootPayload(knex, env, lookup.user, {
                sessionId: sessionEffective,
                forwardedFor,
                userAgent: req.headers['user-agent'],
                clientIp: req.ip,
            });

            sendFwSuccess(reply, env.fw, payload, reqId, { message: 'Grup aktif diubah' });
        } catch (e) {
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });

    /** Mulai impersonasi persona — ditolak total jika FW_DEMO_MODE mati. */
    app.post('/auth/demo-impersonate', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            /** Gate ENV lebih dulu (sebelum auth detail) agar mode mati tidak usable. */
            try {
                assertDemoModeEnabled(env);
            } catch (e) {
                sendErrorFromException(reply, e, reqId, env.apiDebug);

                return;
            }

            const lookup = await requireJwtBearer(req, reply, knex, env, reqId);
            if (lookup === null) {
                return;
            }

            const sessionEffective = resolveSessionHeaderOrJwt(getSessionIdHeader(req), lookup.sessionId);
            if (sessionEffective === null) {
                sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

                return;
            }

            const bodyRaw = req.body;
            const body = bodyRaw && typeof bodyRaw === 'object' ? (bodyRaw as Record<string, unknown>) : {};
            const targetUserId =
                typeof body.user_id === 'string'
                    ? body.user_id.trim()
                    : typeof body.persona_user_id === 'string'
                      ? body.persona_user_id.trim()
                      : '';

            await startDemoImpersonation(knex, env, lookup.user, sessionEffective, targetUserId);

            const xf = req.headers['x-forwarded-for'];
            const forwardedFor = typeof xf === 'string' ? xf : undefined;
            const payload = await buildBootPayload(knex, env, lookup.user, {
                sessionId: sessionEffective,
                forwardedFor,
                userAgent: req.headers['user-agent'],
                clientIp: req.ip,
            });

            sendFwSuccess(reply, env.fw, payload, reqId, { message: 'Mode demo aktif' });
        } catch (e) {
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });

    /** Hentikan impersonasi; kembali ke akun demo tanpa otoritas. */
    app.post('/auth/demo-stop', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const lookup = await requireJwtBearer(req, reply, knex, env, reqId);
            if (lookup === null) {
                return;
            }

            const sessionEffective = resolveSessionHeaderOrJwt(getSessionIdHeader(req), lookup.sessionId);
            if (sessionEffective === null) {
                sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', reqId, 401);

                return;
            }

            await stopDemoImpersonation(knex, env, lookup.user, sessionEffective);

            const xf = req.headers['x-forwarded-for'];
            const forwardedFor = typeof xf === 'string' ? xf : undefined;
            const payload = await buildBootPayload(knex, env, lookup.user, {
                sessionId: sessionEffective,
                forwardedFor,
                userAgent: req.headers['user-agent'],
                clientIp: req.ip,
            });

            sendFwSuccess(reply, env.fw, payload, reqId, { message: 'Mode demo dihentikan' });
        } catch (e) {
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });

    app.put('/auth/profile', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const lookup = await requireJwtBearer(req, reply, knex, env, reqId);
            if (lookup === null) {
                return;
            }

            const validated = validateProfileBody(req.body);
            if (!validated.ok) {
                sendError(reply, 'ERR_VALIDATE_422', validated.message, '', reqId, 422);

                return;
            }

            const storedHash = lookup.passwordHash;
            const applied = await applyProfilePatch(knex, lookup.user.user_id, storedHash, validated.patch);
            if (!applied.ok) {
                sendError(reply, 'ERR_VALIDATE_422', applied.message, '', reqId, 422);

                return;
            }

            const fresh = await loadFwUser(knex, lookup.user.user_id);
            if (fresh === undefined) {
                sendError(reply, 'ERR_RUNTIME_500', 'User tidak ditemukan.', '', reqId, 500);

                return;
            }

            sendFwSuccess(reply, env.fw, { user: serializeUserForApi(fresh) }, reqId, {
                message: 'Profil berhasil diperbarui',
            });
        } catch (e) {
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });

    app.post('/auth/profile/avatar', async (req, reply) => {
        const reqId = getReqId(req);
        try {
            const lookup = await requireJwtBearer(req, reply, knex, env, reqId);
            if (lookup === null) {
                return;
            }

            if (!req.isMultipart()) {
                sendError(reply, 'ERR_VALIDATE_422', 'Gunakan multipart/form-data dengan field avatar.', '', reqId, 422);

                return;
            }

            let buffer: Buffer | null = null;
            for await (const part of req.parts()) {
                if (part.type === 'file' && part.fieldname === 'avatar') {
                    buffer = await part.toBuffer();
                    break;
                }
            }

            if (buffer === null || buffer.length === 0) {
                sendError(reply, 'ERR_VALIDATE_422', 'Pilih file gambar.', '', reqId, 422);

                return;
            }

            if (buffer.length > MAX_AVATAR_BYTES) {
                sendError(reply, 'ERR_VALIDATE_422', 'Ukuran maksimal 2 MB.', '', reqId, 422);

                return;
            }

            const mime = detectImageMime(buffer);
            if (mime === null) {
                sendError(reply, 'ERR_VALIDATE_422', 'File harus berupa gambar.', '', reqId, 422);

                return;
            }

            const ext = extensionForMime(mime);
            const userId = lookup.user.user_id;
            const userDir = path.join(env.publicDiskRoot, 'avatars', userId);
            await rm(userDir, { recursive: true, force: true });
            await mkdir(userDir, { recursive: true });

            const storedName = `avatar_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
            const diskPath = path.join(userDir, storedName);
            await writeFile(diskPath, buffer);

            const relUrl = `avatars/${userId}/${storedName}`;
            const url = `/storage/${relUrl}`;

            await knex('fw_users').where({ user_id: userId }).update({ avatar: url });

            const fresh = await loadFwUser(knex, userId);
            if (fresh === undefined) {
                sendError(reply, 'ERR_RUNTIME_500', 'User tidak ditemukan.', '', reqId, 500);

                return;
            }

            sendFwSuccess(
                reply,
                env.fw,
                {
                    user: serializeUserForApi(fresh),
                    avatar_url: url,
                },
                reqId,
                { message: 'Avatar berhasil diunggah' },
            );
        } catch (e) {
            sendErrorFromException(reply, e, reqId, env.apiDebug);
        }
    });
}
