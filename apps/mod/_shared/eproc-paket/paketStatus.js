/** Label status paket untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  published: 'Diumumkan',
  berjalan: 'Berjalan',
  evaluasi: 'Evaluasi',
  selesai: 'Selesai',
  dibatalkan: 'Dibatalkan',
  tender_ulang: 'Tender Ulang',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  published: 'info',
  berjalan: 'warn',
  evaluasi: 'warn',
  selesai: 'active',
  dibatalkan: 'danger',
  tender_ulang: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  published: 'pi pi-megaphone',
  berjalan: 'pi pi-spinner',
  evaluasi: 'pi pi-search',
  selesai: 'pi pi-check-circle',
  dibatalkan: 'pi pi-ban',
  tender_ulang: 'pi pi-refresh',
};

/** Urutan status untuk filter. */
export const STATUS_ORDER = ['draft', 'published', 'berjalan', 'evaluasi', 'selesai', 'dibatalkan', 'tender_ulang'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Boleh diubah — hanya draft (selaras server). */
export function canEditStatus(status) {
  return status === 'draft';
}

/** Boleh diumumkan — hanya draft. */
export function canPublishStatus(status) {
  return status === 'draft';
}

/** Boleh dibatalkan (sebelum kontrak; server memeriksa kontrak). */
export function canCancelStatus(status) {
  return ['draft', 'published', 'berjalan', 'evaluasi'].includes(status);
}

/** Boleh tender ulang. */
export function canRetenderStatus(status) {
  return ['published', 'berjalan', 'evaluasi'].includes(status);
}
