import bcrypt from 'bcryptjs';
import type { Knex } from 'knex';
import { loadFwUserPublic } from './fwUserColumns.js';
import { verifyPasswordAgainstStoredHash } from './passwordVerify.js';
import type { FwUserRow } from './sanctum.js';
import type { ProfilePatch } from './profileValidation.js';

/**
 * Terapkan patch profil ke `fw_users` (selaras `AuthController::updateProfile`).
 */
export async function applyProfilePatch(
    knex: Knex,
    userId: string,
    currentPasswordHash: string,
    patch: ProfilePatch,
): Promise<{ ok: true } | { ok: false; message: string }> {
    if (patch.password !== undefined) {
        const cur = patch.current_password;
        if (cur === undefined || cur === '') {
            return { ok: false, message: 'Password saat ini wajib diisi untuk mengganti password.' };
        }
        const match = await verifyPasswordAgainstStoredHash(cur, currentPasswordHash);
        if (!match) {
            return { ok: false, message: 'Password saat ini salah.' };
        }
    }

    const row: Record<string, unknown> = {};

    const copy = (key: keyof ProfilePatch) => {
        const v = patch[key];
        if (v !== undefined) {
            row[key as string] = v;
        }
    };

    copy('nama');
    copy('email');
    copy('no_hp');
    copy('nik');
    copy('avatar');
    for (let i = 1; i <= 10; i++) {
        const k = `param${String(i).padStart(2, '0')}` as keyof ProfilePatch;
        copy(k);
    }

    if (patch.meta !== undefined) {
        const m = patch.meta;
        if (m === null) {
            row.meta = null;
        } else if (typeof m === 'object') {
            row.meta = JSON.stringify(m);
        }
    }

    if (patch.password !== undefined) {
        row.password = await bcrypt.hash(patch.password, 10);
    }

    if (Object.keys(row).length > 0) {
        await knex('fw_users').where({ user_id: userId }).update(row);
    }

    return { ok: true };
}

export async function loadFwUser(knex: Knex, userId: string): Promise<FwUserRow | undefined> {
    const row = await loadFwUserPublic(knex, userId);
    if (row === undefined) {
        return undefined;
    }
    return row as FwUserRow;
}
