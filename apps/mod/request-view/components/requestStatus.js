/** Label status request untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  dikirim: 'Dikirim',
  pending: 'Menunggu Persetujuan',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  dikirim: 'info',
  pending: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  dikirim: 'pi pi-send',
  pending: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-exclamation-circle',
};

/** Urutan status untuk filter. */
export const STATUS_ORDER = ['draft', 'dikirim', 'pending', 'dikembalikan', 'disetujui', 'ditolak'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Boleh diubah (selaras server: draft / dikembalikan). */
export function canEditStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh diajukan (ulang) untuk persetujuan. */
export function canSubmitStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh dihapus (selaras server: draft / dikembalikan / ditolak). */
export function canDeleteStatus(status) {
  return ['draft', 'dikembalikan', 'ditolak'].includes(status);
}
