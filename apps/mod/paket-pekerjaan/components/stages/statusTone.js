/** Label + nada status kehadiran (aanwijzing & beauty contest). */
export const KEHADIRAN = {
  menunggu: { label: 'Menunggu verifikasi', tone: 'warn', icon: 'pi pi-clock' },
  hadir: { label: 'Hadir', tone: 'active', icon: 'pi pi-check-circle' },
  tidak_hadir: { label: 'Tidak hadir', tone: 'inactive', icon: 'pi pi-minus-circle' },
  ditolak: { label: 'Ditolak', tone: 'danger', icon: 'pi pi-times-circle' },
};

/** Label metode pertemuan. */
export const METODE_LABEL = { offline: 'Tatap muka', online: 'Daring', hybrid: 'Gabungan' };

/** Label jenis berkas aanwijzing/BC. */
export const BERKAS_LABEL = { berita_acara: 'Berita acara', materi: 'Materi', notulen: 'Notulen', lainnya: 'Lainnya' };

/** Label + nada keputusan pemeriksaan penawaran. */
export const PEMERIKSAAN = {
  menunggu: { label: 'Menunggu pemeriksaan', tone: 'warn', icon: 'pi pi-clock' },
  lengkap: { label: 'Lengkap', tone: 'active', icon: 'pi pi-check-circle' },
  tidak_lengkap: { label: 'Tidak lengkap', tone: 'danger', icon: 'pi pi-times-circle' },
  revisi: { label: 'Perlu revisi', tone: 'info', icon: 'pi pi-pencil' },
};

/** Label + nada verifikasi dokumen penawaran. */
export const DOKUMEN_VERIFIKASI = {
  menunggu: { label: 'Belum diverifikasi', tone: 'warn' },
  terverifikasi: { label: 'Terverifikasi', tone: 'active' },
  ditolak: { label: 'Ditolak', tone: 'danger' },
};

/** Label status ronde penawaran. */
export const RONDE_LABEL = { draft: 'Belum dibuka', ongoing: 'Dibuka', closed: 'Ditutup' };

/** Label jenis dokumen penawaran. */
export const SPH_JENIS_OPTIONS = [
  { label: 'Surat Penawaran Harga', value: 'sph' },
  { label: 'Dokumen Teknis', value: 'teknis' },
  { label: 'Lainnya', value: 'lainnya' },
];

/** Label + nada status sanggah. */
export const SANGGAH = {
  diajukan: { label: 'Diajukan', tone: 'warn', icon: 'pi pi-send' },
  diproses: { label: 'Sedang ditinjau', tone: 'info', icon: 'pi pi-search' },
  diterima: { label: 'Diterima (sesuai)', tone: 'active', icon: 'pi pi-check-circle' },
  ditolak: { label: 'Ditolak (tidak sesuai)', tone: 'danger', icon: 'pi pi-times-circle' },
};

/** Jenis dokumen sanggah. */
export const SANGGAH_JENIS_OPTIONS = ['Surat Sanggah', 'Bukti Pendukung', 'Surat Kuasa', 'Lainnya'];

/** Label status tahap. */
export const TAHAP_STATUS = {
  pending: { label: 'Belum dimulai', tone: 'inactive', icon: 'pi pi-circle' },
  ongoing: { label: 'Berjalan', tone: 'info', icon: 'pi pi-spinner' },
  closed: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
  skipped: { label: 'Dilewati', tone: 'inactive', icon: 'pi pi-forward' },
};
