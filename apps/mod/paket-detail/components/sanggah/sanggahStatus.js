/** Label status sanggah untuk pengguna. */
export const STATUS_LABEL = { diajukan: 'Diajukan', diproses: 'Sedang ditinjau', diterima: 'Diterima (sesuai)', ditolak: 'Ditolak (tidak sesuai)' };

/** Nada warna pil status (kelas drc-status-tag--*). */
export const STATUS_TONE = { diajukan: 'warn', diproses: 'info', diterima: 'active', ditolak: 'danger' };

/** Opsi keputusan panitia. */
export const KEPUTUSAN_OPTIONS = [
  { value: 'diproses', label: 'Mulai tinjau (sedang ditinjau)' },
  { value: 'diterima', label: 'Diterima — sanggah sesuai' },
  { value: 'ditolak', label: 'Ditolak — sanggah tidak sesuai' },
];

/** Jenis dokumen sanggah yang lazim. */
export const JENIS_OPTIONS = ['Surat Sanggah', 'Bukti Pendukung', 'Surat Kuasa', 'Lainnya'];
