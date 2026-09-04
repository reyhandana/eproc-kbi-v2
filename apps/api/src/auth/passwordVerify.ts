import argon2 from 'argon2';
import bcrypt from 'bcryptjs';

/**
 * Verifikasi password terhadap hash di kolom `fw_users.password`:
 * - Bcrypt: `$2a$`, `$2b$`, `$2y$`
 * - Argon2: `$argon2id$`, `$argon2i$`
 *
 * Hash kosong / tidak dikenali → `false` (bukan lempar error).
 */
export async function verifyPasswordAgainstStoredHash(plainPassword: string, storedHash: string): Promise<boolean> {
    const hash = storedHash.trim();
    if (hash === '' || plainPassword === '') {
        return false;
    }

    if (/^\$2[aby]\$\d{2}\$/.test(hash)) {
        return bcrypt.compare(plainPassword, hash);
    }

    if (hash.startsWith('$argon2')) {
        try {
            return await argon2.verify(hash, plainPassword);
        } catch {
            return false;
        }
    }

    return false;
}
