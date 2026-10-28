/**
 * Nomor urut status paket (sama dengan eprocPaketHelpers.PAKET_STATUS_NOMOR).
 * Katalog Semua Pengadaan/Tender: hanya ≥ published (6).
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

/** Label status paket (ex-ProcReq) untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  pending: 'Menunggu Review',
  disetujui: 'Disetujui',
  ditolak: 'Ditolak',
  dikembalikan: 'Revisi',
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
  pending: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
  published: 'info',
  berjalan: 'warn',
  evaluasi: 'warn',
  selesai: 'active',
  dibatalkan: 'inactive',
  tender_ulang: 'inactive',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  pending: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-exclamation-circle',
  published: 'pi pi-megaphone',
  berjalan: 'pi pi-spinner',
  evaluasi: 'pi pi-search',
  selesai: 'pi pi-check-circle',
  dibatalkan: 'pi pi-ban',
  tender_ulang: 'pi pi-refresh',
};

/** Urutan status untuk filter (mengikuti STATUS_NOMOR). */
export const STATUS_ORDER = Object.entries(STATUS_NOMOR)
  .sort((a, b) => a[1] - b[1])
  .map(([k]) => k);

/** Nomor urut status. */
export function statusNomor(status) {
  return STATUS_NOMOR[status] || 0;
}

/** Label status tugas review (bukan status dokumen paket). */
export const TUGAS_LABEL = {
  menunggu: 'Menunggu',
  disetujui: 'Diumumkan',
  ditolak: 'Ditolak',
  dikembalikan: 'Koreksi kembali',
};

/** Nada warna badge tugas review. */
export const TUGAS_TONE = {
  menunggu: 'warn',
  disetujui: 'active',
  ditolak: 'danger',
  dikembalikan: 'danger',
};

/** Ikon PrimeIcons untuk status tugas review. */
export const TUGAS_ICON = {
  menunggu: 'pi pi-clock',
  disetujui: 'pi pi-check-circle',
  ditolak: 'pi pi-times-circle',
  dikembalikan: 'pi pi-replay',
};

/** Label pola pembentukan. */
export const POLA_LABEL = {
  pr_langsung: 'PR Langsung',
  konsolidasi: 'Konsolidasi',
  pemecahan: 'Pemecahan',
};

/** Keterangan singkat tiap pola untuk menu "Buat". */
export const POLA_DESC = {
  pr_langsung: 'Satu Purchase Request disetujui langsung menjadi paket pengadaan.',
  konsolidasi: 'Gabungkan beberapa Purchase Request yang disetujui.',
  pemecahan: 'Pecah satu Purchase Request ke beberapa paket.',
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

/** Boleh diubah user biasa (draft / revisi / disetujui — belum publish). */
export function canEditStatus(status) {
  return ['draft', 'dikembalikan', 'disetujui'].includes(status);
}

/** Status pasca-publish: hanya superadmin + action `proc_req_update_published`. */
export function canEditPublishedStatus(status) {
  return ['published', 'berjalan', 'evaluasi', 'selesai', 'tender_ulang'].includes(status);
}

/** Boleh diajukan (ulang) untuk persetujuan. */
export function canSubmitStatus(status) {
  return ['draft', 'dikembalikan'].includes(status);
}

/** Boleh dihapus (selaras server). */
export function canDeleteStatus(status) {
  return ['draft', 'dikembalikan', 'ditolak'].includes(status);
}

/** Boleh dibatalkan (hanya yang sudah disetujui, belum publish). */
export function canCancelStatus(status) {
  return status === 'disetujui';
}
