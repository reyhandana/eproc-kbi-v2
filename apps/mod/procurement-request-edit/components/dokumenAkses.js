/**
 * Tingkat hak akses dokumen pengadaan (ProcReq).
 * Sinkron kolom `akses`; `publik` = vendor | publish (kompatibilitas lama).
 */

/** Nilai akses yang sah. */
export const DOKUMEN_AKSES_VALUES = Object.freeze(['internal', 'unit', 'vendor', 'publish']);

/** Opsi Select / tampilan. */
export const DOKUMEN_AKSES_OPTIONS = Object.freeze([
  { value: 'internal', label: 'Internal Pengadaan' },
  { value: 'unit', label: 'Dibagikan ke Unit Pengusul' },
  { value: 'vendor', label: 'Dibagikan Vendor' },
  { value: 'publish', label: 'Dipublish' },
]);

/** Label Indonesia untuk kode akses. */
export function dokumenAksesLabel(akses) {
  const hit = DOKUMEN_AKSES_OPTIONS.find((o) => o.value === String(akses ?? '').trim());
  return hit?.label || 'Internal Pengadaan';
}

/** Apakah akses setara “publik” (bisa dilihat vendor / umum). */
export function dokumenAksesPublik(akses) {
  const v = String(akses ?? '').trim();
  return v === 'vendor' || v === 'publish';
}

/**
 * Normalisasi kode akses dari payload / baris lama.
 * @param {unknown} akses
 * @param {unknown} [publikLegacy] fallback boolean kolom publik
 */
export function normalizeDokumenAkses(akses, publikLegacy) {
  const raw = String(akses ?? '').trim().toLowerCase();
  if (DOKUMEN_AKSES_VALUES.includes(raw)) return raw;
  if (publikLegacy === true || publikLegacy === 1 || publikLegacy === '1') return 'publish';
  return 'internal';
}
