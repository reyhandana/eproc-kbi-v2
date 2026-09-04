import { jwtVerify, SignJWT, type JWTPayload } from 'jose';
import { randomUUID } from 'node:crypto';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';
import { FW_USER_PUBLIC_COLUMNS, type FwUserPublicRow } from './fwUserColumns.js';
import type { FwUserRow } from './sanctum.js';

export type JwtAuthContext = {
    user: FwUserPublicRow;
    /** Hash password — hanya untuk verifyPassword di dispatcher, bukan bagian dari ctx.user modul. */
    passwordHash: string;
    jti: string;
    /** `fw_sessions.session_id` dari klaim `sid`. */
    sessionId: string;
};

function secretKey(env: AppEnv): Uint8Array {
    return new TextEncoder().encode(env.jwt.secret);
}

/**
 * Buat tabel denylist `jti` jika belum ada (dev/sqlite; prod bisa juga pakai skrip SQL manual).
 */
export async function ensureJwtRevokedTable(knex: Knex): Promise<void> {
    const has = await knex.schema.hasTable('fw_jwt_revoked_jti');
    if (has) {
        return;
    }

    await knex.schema.createTable('fw_jwt_revoked_jti', (t) => {
        t.string('jti', 64).primary();
        t.dateTime('expires_at').notNullable().index();
    });
}

async function pruneExpiredRevoked(knex: Knex): Promise<void> {
    try {
        /* Bandingkan dengan Date — selaras penyimpanan Knex/SQLite (ms) dan datetime MySQL. */
        await knex('fw_jwt_revoked_jti').where('expires_at', '<', new Date()).delete();
    } catch {
        /* tabel belum ada — abaikan */
    }
}

/** Timestamp terakhir housekeeping denylist `jti` kedaluwarsa — throttle agar tidak tiap request auth. */
let lastRevokedPruneAt = 0;

/** Interval prune denylist dari env (`FW_JWT_REVOKED_PRUNE_INTERVAL_MS`, default 5 menit). */
function revokedPruneIntervalMs(): number {
    const raw = process.env.FW_JWT_REVOKED_PRUNE_INTERVAL_MS;
    if (raw === undefined || raw.trim() === '') {
        return 300_000;
    }
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n) || n < 0) {
        return 300_000;
    }

    return n;
}

/** Jalankan prune denylist hanya jika interval throttle sudah lewat — kurangi beban DB di jalur auth. */
async function maybePruneExpiredRevoked(knex: Knex): Promise<void> {
    const intervalMs = revokedPruneIntervalMs();
    if (intervalMs === 0) {
        await pruneExpiredRevoked(knex);

        return;
    }
    const now = Date.now();
    if (now - lastRevokedPruneAt < intervalMs) {
        return;
    }
    lastRevokedPruneAt = now;
    await pruneExpiredRevoked(knex);
}

/** Reset throttle prune — hanya unit test. */
export function resetJwtRevokedPruneThrottleForTests(): void {
    lastRevokedPruneAt = 0;
}

async function insertRevokedJti(knex: Knex, jti: string, expiresAt: Date): Promise<void> {
    const client = String(knex.client.config.client);
    if (client === 'pg') {
        await knex.raw(
            'INSERT INTO fw_jwt_revoked_jti (jti, expires_at) VALUES (?, ?) ON CONFLICT (jti) DO NOTHING',
            [jti, expiresAt],
        );
        return;
    }

    try {
        await knex('fw_jwt_revoked_jti').insert({
            jti,
            expires_at: expiresAt,
        });
    } catch {
        /* duplikat jti (sqlite) — idempoten */
    }
}

export async function signAccessToken(
    env: AppEnv,
    user: Pick<FwUserRow, 'user_id' | 'username'>,
    sessionId: string,
): Promise<{ token: string; jti: string }> {
    const jti = randomUUID();
    const token = await new SignJWT({
        username: user.username ?? '',
        sid: sessionId,
    })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(user.user_id)
        .setJti(jti)
        .setIssuedAt()
        .setIssuer(env.jwt.iss)
        .setAudience(env.jwt.aud)
        .setExpirationTime(Math.floor(Date.now() / 1000) + env.jwt.expiresInSec)
        .sign(secretKey(env));

    return { token, jti };
}

/**
 * Verifikasi JWT, denylist `jti`, pengguna aktif, sesi `fw_sessions` masih login.
 */
export async function verifyAccessToken(knex: Knex, env: AppEnv, token: string): Promise<JwtAuthContext | null> {
    await maybePruneExpiredRevoked(knex);

    let payload: JWTPayload;
    try {
        const r = await jwtVerify(token, secretKey(env), {
            issuer: env.jwt.iss,
            audience: env.jwt.aud,
            algorithms: ['HS256'],
        });
        payload = r.payload;
    } catch {
        return null;
    }

    const jti = typeof payload.jti === 'string' ? payload.jti : '';
    const sub = typeof payload.sub === 'string' ? payload.sub : '';
    const sid = typeof payload.sid === 'string' ? payload.sid : '';
    const username = typeof payload.username === 'string' ? payload.username : '';
    if (jti === '' || sub === '' || sid === '') {
        return null;
    }

    const revoked = await knex('fw_jwt_revoked_jti').where({ jti }).first();
    if (revoked !== undefined) {
        return null;
    }

    const row = (await knex('fw_users')
        .where({ user_id: sub })
        .select([...FW_USER_PUBLIC_COLUMNS, 'password'])
        .first()) as (FwUserPublicRow & { password?: unknown }) | undefined;
    if (row === undefined || !row.active) {
        return null;
    }
    if ((row.username ?? '') !== username) {
        return null;
    }

    const sess = await knex('fw_sessions')
        .where({ session_id: sid, user_id: sub })
        .whereNull('time_logout')
        .first();
    if (sess === undefined) {
        return null;
    }

    const { password, ...publicUser } = row;
    const passwordHash = typeof password === 'string' ? password : String(password ?? '');

    return { user: publicUser as FwUserPublicRow, passwordHash, jti, sessionId: sid };
}

export type JwtLogoutPayload = {
    jti: string;
    expSec: number;
    sub: string;
    sid: string;
};

/**
 * Verifikasi JWT untuk logout (tanpa cek denylist / sesi — akan dicabut).
 */
export async function verifyJwtForLogout(env: AppEnv, token: string): Promise<JwtLogoutPayload | null> {
    try {
        const { payload } = await jwtVerify(token, secretKey(env), {
            issuer: env.jwt.iss,
            audience: env.jwt.aud,
            algorithms: ['HS256'],
        });
        const jti = typeof payload.jti === 'string' ? payload.jti : '';
        const sub = typeof payload.sub === 'string' ? payload.sub : '';
        const sid = typeof payload.sid === 'string' ? payload.sid : '';
        const exp = typeof payload.exp === 'number' ? payload.exp : 0;
        if (jti === '' || sub === '' || sid === '' || exp <= 0) {
            return null;
        }

        return { jti, expSec: exp, sub, sid };
    } catch {
        return null;
    }
}

export async function revokeJwtByJti(knex: Knex, jti: string, expiresAt: Date): Promise<void> {
    await insertRevokedJti(knex, jti, expiresAt);
}

/**
 * Header `X-Session-Id` wajib sama dengan klaim `sid` bila dikirim (cegah campur token/sesi).
 */
export function resolveSessionHeaderOrJwt(
    headerRaw: string | undefined,
    jwtSessionId: string,
): string | null {
    const h = (headerRaw ?? '').trim();
    if (h === '' || h === '0') {
        return jwtSessionId;
    }
    if (h === jwtSessionId) {
        return jwtSessionId;
    }

    return null;
}
