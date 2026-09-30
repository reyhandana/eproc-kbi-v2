/** Label status paket RUP untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  menunggu_approval: 'Proses Persetujuan',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
  final: 'Final',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  menunggu_approval: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
  final: 'active',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  menunggu_approval: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-exclamation-circle',
  final: 'pi pi-lock',
};

/** Urutan status untuk chip ringkasan/filter. */
export const STATUS_ORDER = ['draft', 'menunggu_approval', 'dikembalikan', 'disetujui', 'ditolak'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Boleh diubah (disetujui hanya dilihat). */
export function canEditStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh diajukan (ulang) untuk persetujuan. */
export function canSubmitStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh dihapus. */
export function canDeleteStatus(status) {
  return ['draft', 'dikembalikan', 'ditolak'].includes(status);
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
