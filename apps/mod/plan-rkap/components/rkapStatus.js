/** Label status pos anggaran untuk pengguna. */
export const STATUS_LABEL = {
  aktif: 'Aktif',
  ditutup: 'Ditutup',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  aktif: 'active',
  ditutup: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  aktif: 'pi pi-check-circle',
  ditutup: 'pi pi-lock',
};

/** Urutan status pada filter. */
export const STATUS_ORDER = ['aktif', 'ditutup'];

/** Label kategori anggaran. */
export const KATEGORI_LABEL = {
  capex: 'CAPEX',
  opex: 'OPEX',
};

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Label kategori (fallback ke nilai mentah). */
export function kategoriLabel(kategori) {
  return KATEGORI_LABEL[kategori] || kategori || '—';
}
