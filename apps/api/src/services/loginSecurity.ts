import type { Knex } from 'knex';
import { verifyPasswordAgainstStoredHash } from '../auth/passwordVerify.js';

/** Hash bcrypt dummy — perbandingan timing-safe bila username tidak ditemukan. */
export const DUMMY_PASSWORD_HASH = '$2y$10$92IXUNpkjO0rOQ5byMi.Ye4oKoEa3Ro9llC/.og/at2.uheWG/igi';

/** Konfigurasi lockout login dari env. */
export type LoginSecurityConfig = {
    maxAttempts: number;
    windowSec: number;
    lockoutSec: number;
};

type AttemptEntry = { count: number; firstAt: number; lockedUntil: number };

/** Counter gagal login per username+IP (in-memory). */
const attempts = new Map<string, AttemptEntry>();

/** Kunci lockout: username normalisasi + IP klien. */
function attemptKey(username: string, ip: string): string {
    return `${username.trim().toLowerCase()}|${ip}`;
}

/** Muat batas lockout dari environment. */
export function loadLoginSecurityConfig(): LoginSecurityConfig {
    return {
        maxAttempts: Math.max(3, Number.parseInt(process.env.FW_LOGIN_LOCKOUT_MAX ?? '5', 10) || 5),
        windowSec: Math.max(60, Number.parseInt(process.env.FW_LOGIN_LOCKOUT_WINDOW_SEC ?? '900', 10) || 900),
        lockoutSec: Math.max(60, Number.parseInt(process.env.FW_LOGIN_LOCKOUT_DURATION_SEC ?? '900', 10) || 900),
    };
}

/** Cek apakah akun/IP sedang terkunci sementara. */
export function isLoginLocked(
    username: string,
    ip: string,
    cfg: LoginSecurityConfig,
): { locked: boolean; retryAfterSec?: number } {
    const key = attemptKey(username, ip);
    const entry = attempts.get(key);
    if (entry === undefined) {
        return { locked: false };
    }
    const now = Date.now();
    if (entry.lockedUntil > now) {
        return { locked: true, retryAfterSec: Math.ceil((entry.lockedUntil - now) / 1000) };
    }
    if (now - entry.firstAt > cfg.windowSec * 1000) {
        attempts.delete(key);

        return { locked: false };
    }

    return { locked: false };
}

/** Catat kegagalan login; aktifkan lockout bila melewati batas. */
export function recordLoginFailure(username: string, ip: string, cfg: LoginSecurityConfig): void {
    const key = attemptKey(username, ip);
    const now = Date.now();
    let entry = attempts.get(key);
    if (entry === undefined || now - entry.firstAt > cfg.windowSec * 1000) {
        entry = { count: 0, firstAt: now, lockedUntil: 0 };
    }
    entry.count += 1;
    if (entry.count >= cfg.maxAttempts) {
        entry.lockedUntil = now + cfg.lockoutSec * 1000;
    }
    attempts.set(key, entry);
}

/** Hapus counter setelah login sukses. */
export function clearLoginAttempts(username: string, ip: string): void {
    attempts.delete(attemptKey(username, ip));
}

/** Audit gagal login ke fw_log_activity (best-effort). */
export async function auditLoginFailure(
    knex: Knex,
    opts: { username: string; ip: string; userAgent?: string; reason: string },
): Promise<void> {
    try {
        await knex('fw_log_activity').insert({
            session_id: '0',
            user_id: '',
            username: opts.username.slice(0, 255),
            date: knex.fn.now(),
            remote_addr: opts.ip,
            client_addr: opts.userAgent ?? '',
            module: 'auth',
            action: 'login_failed',
            status: 'fail',
            data: JSON.stringify({ reason: opts.reason }),
            created_at: knex.fn.now(),
            updated_at: knex.fn.now(),
        });
    } catch {
        /* audit gagal tidak memblokir alur login */
    }
}

/** Verifikasi password dengan hash dummy bila user tidak ada (mitigasi timing). */
export async function verifyLoginPasswordTimingSafe(
    plainPassword: string,
    storedHash: string | null | undefined,
): Promise<boolean> {
    const hash =
        storedHash !== null && storedHash !== undefined && String(storedHash).trim() !== ''
            ? String(storedHash)
            : DUMMY_PASSWORD_HASH;

    return verifyPasswordAgainstStoredHash(plainPassword, hash);
}
