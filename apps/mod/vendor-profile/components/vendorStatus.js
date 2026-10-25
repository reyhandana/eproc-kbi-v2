/** Label status vendor untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  pending: 'Menunggu Verifikasi',
  active: 'Aktif',
  rejected: 'Ditolak',
  blacklisted: 'Blacklist',
  deactivated: 'Nonaktif',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  pending: 'warn',
  active: 'active',
  rejected: 'danger',
  blacklisted: 'danger',
  deactivated: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  pending: 'pi pi-clock',
  active: 'pi pi-check-circle',
  rejected: 'pi pi-times-circle',
  blacklisted: 'pi pi-ban',
  deactivated: 'pi pi-minus-circle',
};

/** Urutan status untuk filter. */
export const STATUS_ORDER = ['draft', 'pending', 'active', 'rejected', 'blacklisted', 'deactivated'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Boleh diubah: draft/ditolak semua; aktif hanya role internal (selaras server). */
export function canEditStatus(status, internal = true) {
  return ['draft', 'rejected'].includes(status) || (status === 'active' && internal);
}

/** Boleh diajukan (ulang) untuk verifikasi. */
export function canSubmitStatus(status) {
  return ['draft', 'rejected'].includes(status);
}

/** Boleh dihapus (hanya draft). */
export function canDeleteStatus(status) {
  return status === 'draft';
}
