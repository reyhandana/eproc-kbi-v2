/**
 * Flag sekali pakai: izinkan masuk AppShell di `/` saat USE_PUBLIC_PAGE=true.
 * Dipakai setelah login, ganti grup, atau demo impersonate (full reload ke `/`).
 * Tanpa flag, guard router mengarahkan `/` → portal `/front`.
 */

/** sessionStorage key — sinkron dengan router/index.js. */
export const FW_ALLOW_ROOT_APP_KEY = 'fw-allow-root-app';

/** Tandai navigasi berikutnya ke `/` boleh masuk aplikasi (bukan portal publik). */
export function markAllowRootApp() {
    try {
        sessionStorage.setItem(FW_ALLOW_ROOT_APP_KEY, '1');
    } catch {
        /* private mode / kuota — abaikan; guard tetap coba jalur in-memory */
    }
}

/** Baca dan hapus flag; true bila reload/navigasi ini boleh ke AppShell. */
export function consumeAllowRootApp() {
    try {
        if (sessionStorage.getItem(FW_ALLOW_ROOT_APP_KEY) === '1') {
            sessionStorage.removeItem(FW_ALLOW_ROOT_APP_KEY);
            return true;
        }
    } catch {
        /* ignore */
    }
    return false;
}
