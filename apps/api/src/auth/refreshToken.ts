import { createHash, randomBytes } from 'node:crypto';
import type { Knex } from 'knex';
import type { AppEnv } from '../config/env.js';

/** Hash refresh token untuk penyimpanan DB (bukan plaintext). */
function hashRefreshToken(plain: string): string {
    return createHash('sha256').update(plain, 'utf8').digest('hex');
}

/** Baris refresh token aktif di DB. */
export type RefreshTokenRow = {
    token_hash: string;
    user_id: string;
    session_id: string;
    expires_at: Date;
};

/** Hasil penerbitan refresh token (plaintext hanya dikirim sekali ke klien/cookie). */
export type IssuedRefreshToken = {
    plain: string;
    tokenHash: string;
    expiresAt: Date;
};

/**
 * Buat tabel refresh token bila belum ada (dev; prod disarankan lewat skrip SQL SSOT).
 */
export async function ensureRefreshTokenTable(knex: Knex): Promise<void> {
    const has = await knex.schema.hasTable('fw_jwt_refresh_tokens');
    if (has) {
        return;
    }

    await knex.schema.createTable('fw_jwt_refresh_tokens', (t) => {
        t.string('token_hash', 64).primary();
        t.string('user_id', 64).notNullable().index();
        t.string('session_id', 64).notNullable().index();
        t.dateTime('expires_at').notNullable().index();
        t.dateTime('created_at').notNullable();
        t.dateTime('revoked_at').nullable();
    });
}

/**
 * Terbitkan refresh token baru untuk sesi login.
 */
export async function issueRefreshToken(
    knex: Knex,
    env: AppEnv,
    userId: string,
    sessionId: string,
): Promise<IssuedRefreshToken> {
    const plain = randomBytes(32).toString('base64url');
    const tokenHash = hashRefreshToken(plain);
    const expiresAt = new Date(Date.now() + env.jwt.refreshExpiresInSec * 1000);
    const now = new Date();

    const client = String(knex.client.config.client);
    if (client === 'pg') {
        await knex.raw(
            `INSERT INTO fw_jwt_refresh_tokens (token_hash, user_id, session_id, expires_at, created_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (token_hash) DO NOTHING`,
            [tokenHash, userId, sessionId, expiresAt, now],
        );
    } else {
        try {
            await knex('fw_jwt_refresh_tokens').insert({
                token_hash: tokenHash,
                user_id: userId,
                session_id: sessionId,
                expires_at: expiresAt,
                created_at: now,
            });
        } catch {
            /* duplikat hash — sangat jarang */
        }
    }

    return { plain, tokenHash, expiresAt };
}

/**
 * Cari refresh token aktif (belum revoke, belum kedaluwarsa).
 */
export async function findValidRefreshToken(knex: Knex, plain: string): Promise<RefreshTokenRow | null> {
    const tokenHash = hashRefreshToken(plain);
    const row = (await knex('fw_jwt_refresh_tokens')
        .where({ token_hash: tokenHash })
        .whereNull('revoked_at')
        .where('expires_at', '>', new Date())
        .first()) as RefreshTokenRow | undefined;

    return row ?? null;
}

/** Cabut satu refresh token (rotasi / logout). */
export async function revokeRefreshTokenByHash(knex: Knex, tokenHash: string): Promise<void> {
    await knex('fw_jwt_refresh_tokens')
        .where({ token_hash: tokenHash })
        .whereNull('revoked_at')
        .update({ revoked_at: new Date() });
}

/** Cabut semua refresh token untuk sesi (logout penuh). */
export async function revokeRefreshTokensForSession(knex: Knex, userId: string, sessionId: string): Promise<void> {
    await knex('fw_jwt_refresh_tokens')
        .where({ user_id: userId, session_id: sessionId })
        .whereNull('revoked_at')
        .update({ revoked_at: new Date() });
}

/**
 * Rotasi refresh token: cabut lama, terbitkan baru (deteksi reuse).
 */
export async function rotateRefreshToken(
    knex: Knex,
    env: AppEnv,
    plainOld: string,
): Promise<{ row: RefreshTokenRow; issued: IssuedRefreshToken } | null> {
    const row = await findValidRefreshToken(knex, plainOld);
    if (row === null) {
        return null;
    }

    await revokeRefreshTokenByHash(knex, row.token_hash);
    const issued = await issueRefreshToken(knex, env, row.user_id, row.session_id);

    return { row, issued };
}

/** Hapus baris refresh token yang sudah kedaluwarsa. */
export async function pruneExpiredRefreshTokens(knex: Knex): Promise<number> {
    try {
        return await knex('fw_jwt_refresh_tokens').where('expires_at', '<', new Date()).del();
    } catch {
        return 0;
    }
}
