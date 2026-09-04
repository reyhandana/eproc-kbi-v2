/**
 * Path relatif `/storage/*` untuk avatar & statis publik (selaras `apps/mod/fw-my-profile/storagePublicPath.ts` + `apps/api/src/http/storagePublicPath.ts`).
 */

/** Normalisasi path/URL ke `/storage/…`; URL eksternal non-storage dikembalikan apa adanya. */
export function normalizeStoragePublicPath(pathOrUrl) {
    const raw = String(pathOrUrl ?? '').trim().replace(/\\/g, '/');
    if (!raw) return '';

    if (/^https?:\/\//i.test(raw)) {
        try {
            const u = new URL(raw);
            if (u.pathname.startsWith('/storage/')) {
                return u.pathname;
            }
        } catch {
            return raw;
        }
        return raw;
    }

    if (raw.startsWith('//')) return raw;

    if (raw.startsWith('/storage/')) return raw;

    if (raw.startsWith('storage/')) {
        return `/storage/${raw.slice('storage/'.length)}`;
    }

    if (raw.startsWith('/avatars/')) {
        return `/storage${raw}`;
    }

    if (raw.startsWith('avatars/')) {
        return `/storage/${raw}`;
    }

    return '';
}

/** URL untuk `<img>` / PrimeVue Avatar — relatif same-origin; prefiks `VITE_API_BASE_URL` bila di-set. */
export function resolveStorageUrlForBrowser(pathOrUrl) {
    const raw = String(pathOrUrl ?? '').trim();
    if (!raw) return '';

    const rel = normalizeStoragePublicPath(raw);
    if (!rel) {
        if (/^https?:\/\//i.test(raw) || raw.startsWith('//')) return raw;
        return '';
    }

    const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
    return apiBase ? `${apiBase}${rel}` : rel;
}
