/**
 * Helper label & unwrap response untuk modul fw-berita.
 */

/** Payload list: array langsung atau legacy terbungkus. */
export function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Satu record dari response data_get. */
export function unwrapRecord(data) {
  return data?.result ?? data ?? null;
}

/** Label jenis artikel. */
export function jenisLabel(j) {
  const x = String(j ?? '').toLowerCase();
  if (x === 'blog') return 'Blog';
  if (x === 'pengumuman') return 'Pengumuman';
  return 'Berita';
}

/** Label status artikel. */
export function statusLabel(st) {
  const s = String(st ?? '').toLowerCase();
  if (s === 'published') return 'Tayang';
  if (s === 'archived') return 'Diarsipkan';
  return 'Draf';
}

/** Deteksi konten HTML (Quill) vs teks polos. */
export function isLikelyHtml(s) {
  return /<[a-z][\s\S]*>/i.test(String(s ?? ''));
}

/** Tampilkan isi artikel: HTML as-is atau paragraf dari teks lama. */
export function formatIsiHtml(isi) {
  const raw = String(isi ?? '').trim();
  if (!raw) return '';
  if (isLikelyHtml(raw)) return raw;
  return raw
    .split(/\n{2,}/)
    .map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`)
    .join('');
}
