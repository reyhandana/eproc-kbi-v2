/** Label status header kontrak untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draf',
  pending_approval: 'Menunggu Persetujuan',
  active: 'Aktif',
  suspended: 'Ditangguhkan',
  completed: 'Selesai',
  closed: 'Ditutup',
  terminated: 'Dihentikan',
  expired: 'Kedaluwarsa',
  cancelled: 'Dibatalkan',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  pending_approval: 'warn',
  active: 'active',
  suspended: 'warn',
  completed: 'info',
  closed: 'inactive',
  terminated: 'danger',
  expired: 'warn',
  cancelled: 'danger',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  pending_approval: 'pi pi-clock',
  active: 'pi pi-check-circle',
  suspended: 'pi pi-pause',
  completed: 'pi pi-flag',
  closed: 'pi pi-lock',
  terminated: 'pi pi-times-circle',
  expired: 'pi pi-calendar-times',
  cancelled: 'pi pi-ban',
};

/** Urutan status untuk filter daftar. */
export const STATUS_ORDER = [
  'draft',
  'pending_approval',
  'active',
  'suspended',
  'completed',
  'closed',
  'terminated',
  'expired',
  'cancelled',
];

/** Label jenis kontrak. */
export const TYPE_LABEL = {
  barang: 'Barang',
  jasa: 'Jasa',
  konstruksi: 'Konstruksi',
};

/** Label metode progres. */
export const PROGRESS_METHOD_LABEL = {
  weighted_milestone: 'Milestone berbobot',
  volume: 'Volume',
  deliverable: 'Deliverable',
};

/** Label metode pembayaran. */
export const PAYMENT_METHOD_LABEL = {
  termin: 'Termin',
  milestone: 'Milestone',
  manual: 'Manual',
};

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Label jenis untuk tabel dan detail. */
export function typeLabel(type) {
  return TYPE_LABEL[type] || type || '—';
}

/** Label metode progres. */
export function progressMethodLabel(value) {
  return PROGRESS_METHOD_LABEL[value] || value || '—';
}

/** Label metode pembayaran. */
export function paymentMethodLabel(value) {
  return PAYMENT_METHOD_LABEL[value] || value || '—';
}
