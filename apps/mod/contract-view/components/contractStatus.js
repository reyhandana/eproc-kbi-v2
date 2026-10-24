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

/** Label jenis dokumen (selaras CONTRACT_DOCUMENT_TYPES di helper). */
export const DOCUMENT_TYPE_LABEL = {
  kontrak: 'Kontrak',
  spk: 'SPK / PO',
  berita_acara: 'Berita acara',
  progres: 'Progres',
  invoice: 'Tagihan',
  bast: 'BAST',
  lampiran: 'Lampiran',
  lain: 'Lainnya',
};

/** Pilihan filter tab riwayat. */
export const ACTIVITY_KIND_LABEL = {
  semua: 'Semua aktivitas',
  kontrak: 'Kontrak',
  dokumen: 'Dokumen',
  progres: 'Progres',
  pembayaran: 'Pembayaran',
  bast: 'Pemeriksaan & BAST',
  addendum: 'Addendum',
};

/** Label status addendum. */
export const AMENDMENT_STATUS_LABEL = {
  draft: 'Draf',
  submitted: 'Menunggu persetujuan',
  approved: 'Disetujui',
  rejected: 'Ditolak',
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

/** Label jenis dokumen untuk daftar. */
export function documentTypeLabel(value) {
  return DOCUMENT_TYPE_LABEL[value] || value || 'Dokumen';
}

/** Label status addendum. */
export function amendmentStatusLabel(value) {
  return AMENDMENT_STATUS_LABEL[value] || value || '—';
}
