import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { resolveSessionHeaderOrJwt, verifyAccessToken } from '../auth/jwt.js';
import { getBearerToken, getSessionIdHeader } from '../http/requestHeaders.js';
import { sendError } from '../framework/apiResponse.js';
import { sendFwSuccess } from '../framework/fwReply.js';
import { realtimeRouteRateLimitConfig } from '../plugins/registerSecurityPlugins.js';
import { assertRealtimeConnectionAllowed } from '../services/realtime/realtimeAuth.js';
import { getRealtimeHub } from '../services/realtime/realtimeHub.js';
import { consumeRealtimeTicket, issueRealtimeTicket } from '../services/realtime/realtimeTicket.js';

/** Ambil ticket query param untuk handshake SSE/WS. */
function readTicketQuery(req: FastifyRequest): string {
    const q = req.query as Record<string, string | undefined>;
    return String(q.ticket ?? '').trim();
}

/** Autentikasi Bearer + sesi — mirror boot/dispatcher. */
async function requireJwtContext(
    knex: Knex,
    env: AppEnv,
    req: FastifyRequest,
    reply: FastifyReply,
): Promise<{ userId: string; sessionId: string } | null> {
    const bearer = getBearerToken(req);
    if (bearer === undefined) {
        sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', null, 401);

        return null;
    }

    const ctx = await verifyAccessToken(knex, env, bearer);
    if (ctx === null) {
        sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', null, 401);

        return null;
    }

    const sessionId = resolveSessionHeaderOrJwt(getSessionIdHeader(req), ctx.sessionId);
    if (sessionId === null) {
        sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', null, 401);

        return null;
    }

    return { userId: ctx.user.user_id, sessionId };
}

/** Map exception domain realtime ke respons HTTP. */
function sendErrorFromRealtime(reply: FastifyReply, err: unknown): void {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.startsWith('ERR_AUTH_401')) {
        sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', msg.split(':').slice(1).join(':').trim(), null, 401);

        return;
    }
    sendError(reply, 'ERR_RUNTIME_500', 'Terjadi kesalahan', '', null, 500);
}

/** Daftar route realtime di scope `/api/{pathPrefix}`. */
export async function registerRealtimeRoutes(
    app: FastifyInstance,
    knex: Knex,
    env: AppEnv,
): Promise<void> {
    if (!env.realtime.enabled) {
        return;
    }

    const hub = getRealtimeHub();
    const base = `/${env.realtime.pathPrefix}`;

    if (env.realtime.wsEnabled) {
        const wsMod = await import('@fastify/websocket');
        await app.register(wsMod.default);
    }

    app.post(`${base}/ticket`, async (req, reply) => {
        const auth = await requireJwtContext(knex, env, req, reply);
        if (auth === null) {
            return;
        }

        try {
            assertRealtimeConnectionAllowed(hub, auth.userId, env.realtime.maxConnectionsPerUser);
        } catch (e) {
            sendErrorFromRealtime(reply, e);

            return;
        }

        const ticket = issueRealtimeTicket(auth.userId, auth.sessionId, env.realtime.ticketTtlSec);
        sendFwSuccess(reply, env.fw, { ticket, expires_in: env.realtime.ticketTtlSec }, null);
    });

    if (env.realtime.sseEnabled) {
        app.get(`${base}/sse`, { ...realtimeRouteRateLimitConfig(env) }, async (req, reply) => {
            const ticket = readTicketQuery(req);
            const auth = consumeRealtimeTicket(ticket);
            if (auth === null) {
                sendError(reply, 'ERR_AUTH_401', 'Unauthenticated', '', null, 401);

                return;
            }

            try {
                assertRealtimeConnectionAllowed(hub, auth.userId, env.realtime.maxConnectionsPerUser);
            } catch (e) {
                sendErrorFromRealtime(reply, e);

                return;
            }

            reply.hijack();
            reply.raw.writeHead(200, {
                'Content-Type': 'text/event-stream',
                'Cache-Control': 'no-cache, no-transform',
                Connection: 'keep-alive',
                'X-Accel-Buffering': 'no',
            });
            reply.raw.write(': connected\n\n');

            const connId = randomUUID();
            let heartbeat: ReturnType<typeof setInterval> | null = null;
            const cleanup = (): void => {
                if (heartbeat !== null) {
                    clearInterval(heartbeat);
                }
                unsub();
            };
            const unsub = hub.subscribe(connId, {
                userId: auth.userId,
                sessionId: auth.sessionId,
                channels: ['*'],
                send: (payload) => {
                    try {
                        reply.raw.write(`data: ${JSON.stringify(payload)}\n\n`);
                    } catch {
                        /* koneksi putus */
                    }
                },
                /** Sesi di-revoke (logout/force-logout) — beri tahu klien lalu tutup stream. */
                close: () => {
                    try {
                        reply.raw.write('event: session_revoked\ndata: {}\n\n');
                    } catch {
                        /* koneksi sudah putus */
                    }
                    cleanup();
                    try {
                        reply.raw.end();
                    } catch {
                        /* koneksi sudah putus */
                    }
                },
            });

            const heartbeatMs = env.realtime.heartbeatSec * 1000;
            heartbeat = setInterval(() => {
                try {
                    reply.raw.write(': ping\n\n');
                } catch {
                    if (heartbeat !== null) {
                        clearInterval(heartbeat);
                    }
                }
            }, heartbeatMs);

            req.raw.on('close', cleanup);
            req.raw.on('error', cleanup);
        });
    }

    if (env.realtime.wsEnabled) {
        app.get(`${base}/ws`, { websocket: true, ...realtimeRouteRateLimitConfig(env) }, (connection, req) => {
            const socket = connection.socket;
            const ticket = readTicketQuery(req);
            const auth = consumeRealtimeTicket(ticket);
            if (auth === null) {
                socket.close(4401, 'Unauthorized');

                return;
            }

            try {
                assertRealtimeConnectionAllowed(hub, auth.userId, env.realtime.maxConnectionsPerUser);
            } catch {
                socket.close(4401, 'Too many connections');

                return;
            }

            const connId = randomUUID();
            const unsub = hub.subscribe(connId, {
                userId: auth.userId,
                sessionId: auth.sessionId,
                channels: ['*'],
                send: (payload) => {
                    if (socket.readyState === socket.OPEN) {
                        socket.send(
                            JSON.stringify({
                                type: 'event',
                                channel: payload.channel,
                                event: payload.event,
                                data: payload.data,
                            }),
                        );
                    }
                },
                /** Sesi di-revoke (logout/force-logout) — tutup socket; listener `close` di bawah menangani cleanup. */
                close: () => {
                    if (socket.readyState === socket.OPEN) {
                        socket.close(4401, 'Sesi berakhir');
                    }
                },
            });

            const heartbeatMs = env.realtime.heartbeatSec * 1000;
            const heartbeat = setInterval(() => {
                if (socket.readyState === socket.OPEN) {
                    socket.send(JSON.stringify({ type: 'pong' }));
                }
            }, heartbeatMs);

            const cleanup = (): void => {
                clearInterval(heartbeat);
                unsub();
            };

            socket.on('close', cleanup);
            socket.on('error', cleanup);

            socket.send(JSON.stringify({ type: 'ready' }));

            socket.on('message', (raw: Buffer | ArrayBuffer | Buffer[]) => {
                let msg: Record<string, unknown>;
                try {
                    msg = JSON.parse(String(raw)) as Record<string, unknown>;
                } catch {
                    return;
                }

                const type = String(msg.type ?? '');
                if (type === 'ping') {
                    socket.send(JSON.stringify({ type: 'pong' }));

                    return;
                }
                if (type === 'subscribe' && Array.isArray(msg.channels)) {
                    const channels = msg.channels.map((c) => String(c).trim()).filter(Boolean);
                    hub.updateChannels(connId, channels.length > 0 ? channels : ['*']);
                    socket.send(JSON.stringify({ type: 'subscribed', channels }));
                }
            });
        });
    }
}
