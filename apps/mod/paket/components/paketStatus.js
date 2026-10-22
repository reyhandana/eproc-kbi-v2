/**
 * Status paket + nomor urut alur.
 * Katalog Semua Pengadaan / Tender: hanya status_nomor ≥ published (6).
 */
export const STATUS_NOMOR = {
  draft: 1,
  dikembalikan: 2,
  pending: 3,
  ditolak: 4,
  disetujui: 5,
  published: 6,
  berjalan: 7,
  evaluasi: 8,
  selesai: 9,
  dibatalkan: 10,
  tender_ulang: 11,
};

/** Ambang tampilan katalog tender. */
export const STATUS_NOMOR_KATALOG_MIN = STATUS_NOMOR.published;

/** Label status paket untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  dikembalikan: 'Revisi',
  pending: 'Proses Persetujuan',
  ditolak: 'Ditolak',
  disetujui: 'Disetujui',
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
  dikembalikan: 'danger',
  pending: 'warn',
  ditolak: 'danger',
  disetujui: 'active',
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
  dikembalikan: 'pi pi-exclamation-circle',
  pending: 'pi pi-clock',
  ditolak: 'pi pi-times-circle',
  disetujui: 'pi pi-check-circle',
  published: 'pi pi-megaphone',
  berjalan: 'pi pi-spinner',
  evaluasi: 'pi pi-search',
  selesai: 'pi pi-check-circle',
  dibatalkan: 'pi pi-ban',
  tender_ulang: 'pi pi-refresh',
};

/** Urutan status untuk filter (sesuai status_nomor). */
export const STATUS_ORDER = Object.entries(STATUS_NOMOR)
  .sort((a, b) => a[1] - b[1])
  .map(([k]) => k);

/** Status yang tampil di filter katalog (published ke atas). */
export const STATUS_ORDER_KATALOG = STATUS_ORDER.filter((s) => STATUS_NOMOR[s] >= STATUS_NOMOR_KATALOG_MIN);

/** Nomor urut status. */
export function statusNomor(status) {
  return STATUS_NOMOR[status] || 0;
}

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/**
 * Ubah data pengadaan TIDAK di modul katalog (paket / tender / …).
 * Edit hanya lewat `procurement-request` → `procurement-paket-edit`.
 */
export function canEditStatus(_status) {
  return false;
}

/** Boleh diumumkan — disetujui (atau draft legacy). */
export function canPublishStatus(status) {
  return status === 'disetujui' || status === 'draft';
}

/** Boleh dibatalkan (sebelum kontrak; server memeriksa kontrak). */
export function canCancelStatus(status) {
  return ['draft', 'disetujui', 'published', 'berjalan', 'evaluasi'].includes(status);
}

/** Boleh tender ulang. */
export function canRetenderStatus(status) {
  return ['published', 'berjalan', 'evaluasi'].includes(status);
}
