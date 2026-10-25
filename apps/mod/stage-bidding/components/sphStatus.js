/** Label keputusan pemeriksaan penawaran. */
export const PEMERIKSAAN_LABEL = { menunggu: 'Menunggu pemeriksaan', lengkap: 'Lengkap', tidak_lengkap: 'Tidak lengkap', revisi: 'Perlu revisi' };

/** Nada warna pil keputusan (kelas drc-status-tag--*). */
export const PEMERIKSAAN_TONE = { menunggu: 'warn', lengkap: 'active', tidak_lengkap: 'danger', revisi: 'info' };

/** Label verifikasi dokumen. */
export const DOKUMEN_LABEL = { menunggu: 'Belum diverifikasi', terverifikasi: 'Terverifikasi', ditolak: 'Ditolak' };

/** Nada warna verifikasi dokumen. */
export const DOKUMEN_TONE = { menunggu: 'warn', terverifikasi: 'active', ditolak: 'danger' };

/** Label status tahap SPH untuk daftar. */
export const TAHAP_LABEL = { belum: 'Belum ada penawaran', diperiksa: 'Sedang diperiksa', selesai: 'Selesai diperiksa' };

/** Nada warna pil tahap SPH. */
export const TAHAP_TONE = { belum: 'inactive', diperiksa: 'warn', selesai: 'active' };

/** Ikon pil tahap SPH. */
export const TAHAP_ICON = { belum: 'pi pi-clock', diperiksa: 'pi pi-spinner', selesai: 'pi pi-check-circle' };

/** Label status ronde bidding. */
export const RONDE_LABEL = { draft: 'Draf', ongoing: 'Berjalan', closed: 'Ditutup' };

/** Label keputusan; penyedia yang belum mengirim ditandai terpisah. */
export function pemeriksaanLabel(row) {
  if (!row.sudah_kirim) return 'Belum mengirim';
  return PEMERIKSAAN_LABEL[row.status || 'menunggu'] || row.status;
}

/** Nada warna keputusan untuk satu baris peserta. */
export function pemeriksaanTone(row) {
  if (!row.sudah_kirim) return 'inactive';
  return PEMERIKSAAN_TONE[row.status || 'menunggu'] || 'inactive';
}

/** Pilihan jenis dokumen penawaran (penyedia). */
export const SPH_JENIS_OPTIONS = [
  { label: 'Surat Penawaran Harga', value: 'sph' },
  { label: 'Dokumen Teknis', value: 'teknis' },
  { label: 'Lainnya', value: 'lainnya' },
];

/** Urutan status tahap pada filter. */
export const TAHAP_ORDER = ['belum', 'diperiksa', 'selesai'];

/** Label + nada keputusan pemeriksaan untuk penyedia ("belum kirim" bila belum mengirim). */
export function sayaLabel(row) {
  if (!row.saya_kirim) return 'Belum mengirim';
  return PEMERIKSAAN_LABEL[row.saya_status || 'menunggu'] || row.saya_status;
}

/** Nada warna keputusan untuk penyedia. */
export function sayaTone(row) {
  if (!row.saya_kirim) return 'inactive';
  return PEMERIKSAAN_TONE[row.saya_status || 'menunggu'] || 'inactive';
}

/** Penawaran boleh dikirim/diperbarui hanya selama tahap berjalan (selaras aturan server). */
export function bisaKirim(tahapStatus) {
  return tahapStatus === 'ongoing';
}
