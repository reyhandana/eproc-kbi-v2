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
