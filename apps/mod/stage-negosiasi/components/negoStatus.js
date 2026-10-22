/** Label status penyedia pada negosiasi. */
export const STATUS_LABEL = { menunggu: 'Menunggu', tidak_hadir: 'Tidak hadir', ditunda: 'Ditunda', lanjut: 'Ke tahap selanjutnya' };

/** Nada warna pil status penyedia (kelas drc-status-tag--*). */
export const STATUS_TONE = { menunggu: 'warn', tidak_hadir: 'danger', ditunda: 'info', lanjut: 'active' };

/** Opsi status untuk Select. */
export const STATUS_OPTIONS = Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }));

/** Label status berita acara. */
export const BA_LABEL = { draft: 'Belum diajukan', pending_ba: 'Menunggu persetujuan', approved: 'Disetujui', rejected: 'Ditolak' };

/** Nada warna pil BA. */
export const BA_TONE = { draft: 'inactive', pending_ba: 'warn', approved: 'active', rejected: 'danger' };

/** Pilihan pajak (PPN/PPh). */
export const PAJAK_OPTIONS = [
  { value: 1, label: 'Harga termasuk PPN dan tidak termasuk PPh' },
  { value: 2, label: 'Harga tidak termasuk PPN dan tidak termasuk PPh' },
  { value: 3, label: 'Harga termasuk PPN dan termasuk PPh' },
  { value: 4, label: 'Harga tidak termasuk PPN dan termasuk PPh' },
];

/** Tipe jangka waktu. */
export const JANGKA_OPTIONS = [
  { value: 'ikatan_kerja_sama', label: 'Ikatan kerja sama' },
  { value: 'jangka_waktu_pekerjaan', label: 'Jangka waktu pekerjaan / pengiriman' },
  { value: 'ikatan_jangka', label: 'Ikatan kerja sama & jangka waktu pekerjaan / pengiriman' },
];

/** Satuan ikatan kerja sama dan tipe hari pekerjaan. */
export const IKATAN_SATUAN_OPTIONS = [{ value: 'hari', label: 'Hari' }, { value: 'bulan', label: 'Bulan' }, { value: 'tahun', label: 'Tahun' }];
export const HARI_TIPE_OPTIONS = [{ value: 'kalender', label: 'Hari kalender' }, { value: 'kerja', label: 'Hari kerja' }, { value: 'minggu', label: 'Minggu' }, { value: 'bulan', label: 'Bulan' }];
