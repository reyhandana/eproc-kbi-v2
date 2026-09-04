/**
 * Uji integrasi ringkas realtime — jalankan: npx tsx apps/api/src/routes/realtime.integration.test.ts
 * Membutuhkan DB + .env apps/api (sama seperti server:dev).
 */
import 'dotenv/config';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadEnv } from '../config/env.js';
import { buildApp } from '../app.js';
import { setKnexFromEnv, getKnex, destroyKnex } from '../db/knex.js';
import { signAccessToken } from '../auth/jwt.js';
import { ensureJwtRevokedTable } from '../auth/jwt.js';
import { ensureRefreshTokenTable } from '../auth/refreshToken.js';

test('realtime disabled — route tidak terdaftar', async () => {
    process.env.FW_REALTIME_ENABLED = 'false';
    const env = loadEnv();
    setKnexFromEnv(env);
    const knex = getKnex();
    await ensureJwtRevokedTable(knex);
    await ensureRefreshTokenTable(knex);
    const app = await buildApp(env);
    const res = await app.inject({ method: 'GET', url: '/api/rt/sse?ticket=x' });
    assert.equal(res.statusCode, 404);
    await app.close();
    await destroyKnex();
});

test('realtime enabled — ticket + SSE handshake', async () => {
    process.env.FW_REALTIME_ENABLED = 'true';
    process.env.FW_REALTIME_SSE_ENABLED = 'true';
    process.env.FW_REALTIME_WS_ENABLED = 'false';
    const env = loadEnv();
    setKnexFromEnv(env);
    const knex = getKnex();
    await ensureJwtRevokedTable(knex);
    await ensureRefreshTokenTable(knex);

    const user = await knex('fw_users').where({ active: 1 }).first();
    assert.ok(user, 'butuh minimal satu fw_users aktif');

    const userId = String((user as { user_id: string }).user_id);
    const username = String((user as { username: string }).username ?? '');

    const sessionId = 'test-realtime-session-' + Date.now();
    await knex('fw_sessions').insert({
        session_id: sessionId,
        user_id: userId,
        group_id: 'developer',
        ip_address: '127.0.0.1',
        user_agent: 'integration-test',
        time_login: knex.fn.now(),
        kode_client: env.fw.kodeClient,
    });

    const { token } = await signAccessToken(env, { user_id: userId, username }, sessionId);

    const app = await buildApp(env);

    const ticketRes = await app.inject({
        method: 'POST',
        url: '/api/rt/ticket',
        headers: {
            authorization: `Bearer ${token}`,
            'x-session-id': sessionId,
        },
    });
    assert.equal(ticketRes.statusCode, 200, ticketRes.body);
    const ticketBody = JSON.parse(ticketRes.body) as { success: boolean; result: { ticket: string } };
    assert.equal(ticketBody.success, true);
    assert.ok(ticketBody.result.ticket);

    const sseNoTicket = await app.inject({ method: 'GET', url: '/api/rt/sse' });
    assert.equal(sseNoTicket.statusCode, 401);

    await knex('fw_sessions').where({ session_id: sessionId }).delete();
    await app.close();
    await destroyKnex();
});
