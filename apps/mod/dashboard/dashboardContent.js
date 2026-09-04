/**
 * Helper tampilan konten berita/pengumuman pada dashboard.
 */

/** Deteksi konten HTML (Quill) vs teks polos. */
export function isLikelyHtml(value) {
    return /<[a-z][\s\S]*>/i.test(String(value ?? ''));
}

/** Tampilkan isi artikel: HTML as-is atau paragraf dari teks polos. */
export function formatIsiHtml(isi) {
    const raw = String(isi ?? '').trim();
    if (!raw) return '';
    if (isLikelyHtml(raw)) return raw;
    return raw
        .split(/\n{2,}/)
        .map((paragraph) => `<p>${paragraph.replace(/\n/g, '<br>')}</p>`)
        .join('');
}
