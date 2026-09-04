/** Scope cache re-auth password modul (mis. dev-db-explorer). */
const cache = new Map<string, number>();

/** TTL default cache verifikasi password (detik). */
export function reauthCacheTtlSec(): number {
    return Math.max(60, Number.parseInt(process.env.FW_REAUTH_CACHE_TTL_SEC ?? '300', 10) || 300);
}

/** Kunci cache per user + scope operasi. */
function cacheKey(userId: string, scope: string): string {
    return `${userId}:${scope}`;
}

/** True bila verifikasi password masih valid dalam window cache. */
export function isPasswordReauthCached(userId: string, scope: string): boolean {
    const exp = cache.get(cacheKey(userId, scope));
    if (exp === undefined) {
        return false;
    }
    if (Date.now() > exp) {
        cache.delete(cacheKey(userId, scope));

        return false;
    }

    return true;
}

/** Simpan verifikasi sukses hingga TTL habis. */
export function setPasswordReauthCached(userId: string, scope: string, ttlSec = reauthCacheTtlSec()): void {
    cache.set(cacheKey(userId, scope), Date.now() + ttlSec * 1000);
}

/** Hapus cache scope (logout / rotasi password). */
export function clearPasswordReauthCache(userId: string, scope?: string): void {
    if (scope !== undefined) {
        cache.delete(cacheKey(userId, scope));

        return;
    }
    for (const key of cache.keys()) {
        if (key.startsWith(`${userId}:`)) {
            cache.delete(key);
        }
    }
}

/**
 * Wajibkan password akun bila cache belum ada; set cache setelah verifikasi sukses.
 */
export async function assertPasswordReauthOrCache(
    userId: string,
    scope: string,
    password: unknown,
    verifyPassword: (plain: string) => Promise<boolean>,
    emptyMessage: string,
    wrongMessage = 'ERR_VALIDATE_422: Password salah',
): Promise<void> {
    if (isPasswordReauthCached(userId, scope)) {
        return;
    }

    const plain = String(password ?? '').trim();
    if (plain === '') {
        throw new Error(emptyMessage);
    }

    const ok = await verifyPassword(plain);
    if (!ok) {
        throw new Error(wrongMessage);
    }

    setPasswordReauthCached(userId, scope);
}
