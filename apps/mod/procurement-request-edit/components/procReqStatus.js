/** Label status Procurement Request untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  pending: 'Proses Persetujuan',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
  menjadi_paket: 'Menjadi Paket',
  dibatalkan: 'Dibatalkan',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  pending: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
  menjadi_paket: 'info',
  dibatalkan: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  pending: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-exclamation-circle',
  menjadi_paket: 'pi pi-box',
  dibatalkan: 'pi pi-ban',
};

/** Urutan status untuk filter. */
export const STATUS_ORDER = ['draft', 'pending', 'dikembalikan', 'disetujui', 'ditolak', 'menjadi_paket', 'dibatalkan'];

/** Label pola pembentukan. */
export const POLA_LABEL = {
  pr_langsung: 'PR Langsung',
  konsolidasi: 'Konsolidasi',
  pemecahan: 'Pemecahan',
};

/** Keterangan singkat tiap pola untuk menu "Buat". */
export const POLA_DESC = {
  pr_langsung: 'Satu Purchase Request disetujui langsung menjadi Procurement Request.',
  konsolidasi: 'Gabungkan beberapa Purchase Request yang disetujui.',
  pemecahan: 'Pecah satu Purchase Request ke beberapa Procurement Request.',
};

/** Ikon tiap pola. */
export const POLA_ICON = {
  pr_langsung: 'pi pi-bolt',
  konsolidasi: 'pi pi-objects-column',
  pemecahan: 'pi pi-sitemap',
};

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Label pola (fallback ke nilai mentah). */
export function polaLabel(pola) {
  const key = pola === 'rup_langsung' ? 'pr_langsung' : pola;
  return POLA_LABEL[key] || pola || '—';
}

/** Boleh diubah (selaras server: draft / dikembalikan). */
export function canEditStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh diajukan (ulang) untuk persetujuan. */
export function canSubmitStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh dihapus (selaras server). */
export function canDeleteStatus(status) {
  return ['draft', 'dikembalikan', 'ditolak'].includes(status);
}

/** Boleh dibatalkan (hanya yang sudah disetujui). */
export function canCancelStatus(status) {
  return status === 'disetujui';
}
