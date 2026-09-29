/** Label status paket RUP untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  menunggu_approval: 'Menunggu approval',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Dikembalikan',
  final: 'Final',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  menunggu_approval: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'info',
  final: 'active',
};

/** Urutan status untuk chip ringkasan/filter. */
export const STATUS_ORDER = ['draft', 'menunggu_approval', 'dikembalikan', 'disetujui', 'ditolak'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Boleh diubah (disetujui: pagu terkunci bila sudah terikat request; dicek server). */
export function canEditStatus(status) {
  return ['draft', 'dikembalikan', 'disetujui'].includes(status);
}

/** Boleh diajukan (ulang) untuk persetujuan. */
export function canSubmitStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh dihapus. */
export function canDeleteStatus(status) {
  return ['draft', 'dikembalikan', 'ditolak'].includes(status);
}
