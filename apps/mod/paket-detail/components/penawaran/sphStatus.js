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
