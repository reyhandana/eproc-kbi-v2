/** Label status request untuk pengguna. */
export const STATUS_LABEL = {
  dikirim: 'Dikirim',
  pending: 'Proses Persetujuan',
  disetujui: 'Disetujui',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  dikirim: 'info',
  pending: 'warn',
  disetujui: 'active',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  dikirim: 'pi pi-send',
  pending: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
};

/** Urutan status filter (hanya yang sedang berjalan). */
export const STATUS_ORDER = ['dikirim', 'pending', 'disetujui'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}
