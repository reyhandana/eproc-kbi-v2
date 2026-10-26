/**
 * URL pratinjau dari API → path relatif same-origin (proxy Vite / SPA).
 * Menghindari fetch ke host:port Node langsung yang salah di lingkungan dev.
 */
export function resolvePreviewUrlForBrowser(apiUrl) {
  const raw = String(apiUrl ?? '').trim();
  if (!raw) return '';
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const base =
      typeof window !== 'undefined' && window.location?.href
        ? window.location.href
        : 'http://localhost';
    const u = new URL(raw, base);
    if (u.pathname.startsWith('/api/')) {
      return `${u.pathname}${u.search}`;
    }
  } catch {
    /* pakai apa adanya */
  }
  return raw;
}

/**
 * URL pratinjau media latar login di disk publik `/storage/login/{name}`.
 * @param {string} fileName basename berkas
 * @param {string|number} [cacheKey] cache-bust query
 */
export function resolveLoginMediaPreviewUrl(fileName, cacheKey = '') {
  const name = String(fileName ?? '').trim().replace(/\\/g, '/').split('/').pop();
  if (!name || name === '.' || name === '..') return '';
  if (!/^[a-zA-Z0-9._-]+$/.test(name)) return '';
  const q = cacheKey !== '' && cacheKey != null ? `?v=${encodeURIComponent(String(cacheKey))}` : '';
  return `/storage/login/${encodeURIComponent(name)}${q}`;
}
