import { randomInt } from 'node:crypto';
import type { Knex } from 'knex';

/** Alfabet base62 untuk user_id — a-z, A-Z, 0-9. */
export const FW_USER_ID_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Panjang default user_id baru (karakter base62). */
export const FW_USER_ID_DEFAULT_LENGTH = 40;

/** Pola validasi charset user_id hasil generator. */
export const FW_USER_ID_PATTERN = /^[a-zA-Z0-9]+$/;

/** Resolve panjang user_id dari env opsional; fallback ke default repo. */
export function resolveFwUserIdLength(): number {
    const raw = String(process.env.FW_USER_ID_LENGTH ?? '').trim();
    if (raw === '') {
        return FW_USER_ID_DEFAULT_LENGTH;
    }
    const n = Number.parseInt(raw, 10);
    if (n === 32 || n === 40) {
        return n;
    }

    return FW_USER_ID_DEFAULT_LENGTH;
}

/** String base62 kriptografis dengan lebar tetap. */
export function randomBase62String(length: number): string {
    if (!Number.isInteger(length) || length < 1) {
        throw new Error('ERR_VALIDATE_422: invalid user_id length');
    }

    let result = '';
    for (let i = 0; i < length; i++) {
        result += FW_USER_ID_ALPHABET[randomInt(FW_USER_ID_ALPHABET.length)];
    }

    return result;
}

/** Generate user_id unik di fw_users; retry bila tabrakan UNIQUE (sangat jarang). */
export async function generateUniqueFwUserId(
    knex: Knex,
    options?: { length?: number; maxAttempts?: number },
): Promise<string> {
    const length = options?.length ?? resolveFwUserIdLength();
    const maxAttempts = options?.maxAttempts ?? 10;

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const candidate = randomBase62String(length);
        const existing = await knex('fw_users').where({ user_id: candidate }).first();
        if (existing === undefined) {
            return candidate;
        }
    }

    throw new Error('ERR_RUNTIME_500: failed to generate unique user_id');
}
