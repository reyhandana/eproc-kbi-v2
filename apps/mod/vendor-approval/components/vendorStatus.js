/** Label status vendor untuk pengguna. */
export const STATUS_LABEL = {
  onboarding: 'Onboarding',
  draft: 'Onboarding',
  pending: 'Proses Verifikasi',
  rejected: 'Proses Verifikasi',
  active: 'Aktif',
  blacklisted: 'Blacklist',
  deactivated: 'Nonaktif',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  onboarding: 'inactive',
  draft: 'inactive',
  pending: 'warn',
  active: 'active',
  rejected: 'danger',
  blacklisted: 'danger',
  deactivated: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  onboarding: 'pi pi-file',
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

/** Label status tugas approval untuk approver. */
export const TUGAS_LABEL = {
  menunggu: 'Menunggu Anda',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
};

/** Nada warna badge status tugas. */
export const TUGAS_TONE = { menunggu: 'warn', disetujui: 'active', ditolak: 'danger', dikembalikan: 'danger' };

/** Ikon badge status tugas. */
export const TUGAS_ICON = {
  menunggu: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-exclamation-circle',
};
