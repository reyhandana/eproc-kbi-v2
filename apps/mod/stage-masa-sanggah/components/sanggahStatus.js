/** Label status sanggah untuk pengguna. */
export const STATUS_LABEL = { diajukan: 'Diajukan', diproses: 'Sedang ditinjau', diterima: 'Diterima (sesuai)', ditolak: 'Ditolak (tidak sesuai)' };

/** Nada warna pil status sanggah (kelas drc-status-tag--*). */
export const STATUS_TONE = { diajukan: 'warn', diproses: 'info', diterima: 'active', ditolak: 'danger' };

/** Opsi keputusan panitia. */
export const KEPUTUSAN_OPTIONS = [
  { value: 'diproses', label: 'Mulai tinjau (sedang ditinjau)' },
  { value: 'diterima', label: 'Diterima — sanggah sesuai' },
  { value: 'ditolak', label: 'Ditolak — sanggah tidak sesuai' },
];

/** Jenis dokumen sanggah yang lazim. */
export const JENIS_OPTIONS = ['Surat Sanggah', 'Bukti Pendukung', 'Surat Kuasa', 'Lainnya'];

/** Status masa sanggah (tahap): label, nada warna, ikon. */
export const MASA_STATUS = {
  pending: { label: 'Belum Dimulai', tone: 'inactive', icon: 'pi pi-circle' },
  ongoing: { label: 'Berjalan', tone: 'info', icon: 'pi pi-spinner' },
  closed: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
  skipped: { label: 'Dilewati', tone: 'inactive', icon: 'pi pi-forward' },
};

/** Urutan status pada filter. */
export const MASA_STATUS_ORDER = ['pending', 'ongoing', 'closed', 'skipped'];

/** Sanggah baru boleh dicatat/diajukan hanya selama masa sanggah berjalan (selaras aturan server). */
export function bisaCatat(tahapStatus) {
  return tahapStatus === 'ongoing';
}

/** Sanggah masih dapat diubah (belum diterima/ditolak). */
export function bisaDiubah(status) {
  return ['diajukan', 'diproses'].includes(String(status ?? 'diajukan'));
}
