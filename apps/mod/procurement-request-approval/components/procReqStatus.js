/** Label status Procurement Request untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  dikirim: 'Dikirim',
  pending: 'Proses Persetujuan',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
  menjadi_paket: 'Menjadi Paket',
  dibatalkan: 'Dibatalkan',
};

/** Nada warna badge per status PR. */
export const STATUS_TONE = {
  draft: 'inactive',
  dikirim: 'info',
  pending: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
  menjadi_paket: 'info',
  dibatalkan: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status PR. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  dikirim: 'pi pi-send',
  pending: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-exclamation-circle',
  menjadi_paket: 'pi pi-box',
  dibatalkan: 'pi pi-ban',
};

/** Urutan status untuk chip ringkasan/filter. */
export const STATUS_ORDER = ['draft', 'dikirim', 'pending', 'dikembalikan', 'disetujui', 'ditolak'];

/** Label pola pembentukan ProcReq. */
export const POLA_LABEL = {
  pr_langsung: 'PR Langsung',
  konsolidasi: 'Konsolidasi',
  pemecahan: 'Pemecahan',
  rup_langsung: 'RUP Langsung (legacy)',
};

/** Label pola (fallback ke nilai mentah). */
export function polaLabel(pola) {
  const key = String(pola ?? '').trim();
  return POLA_LABEL[key] || pola || '—';
}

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
