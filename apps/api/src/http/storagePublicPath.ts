/** Normalisasi path/URL avatar & statis publik ke path relatif `/storage/…`. Selaras `apps/mod/fw-my-profile/storagePublicPath.ts`. */
export function normalizeStoragePublicPath(pathOrUrl: string | null | undefined): string {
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

  if (raw.startsWith('/photo/')) {
    return `/storage${raw}`;
  }

  if (raw.startsWith('photo/')) {
    return `/storage/${raw}`;
  }

  return '';
}

/** Path dapat dilayani lewat GET `/storage/*` (avatar, logo branding di `photo/`, …). */
export function isStoragePublicPath(pathOrUrl: string | null | undefined): boolean {
  return normalizeStoragePublicPath(pathOrUrl) !== '';
}
