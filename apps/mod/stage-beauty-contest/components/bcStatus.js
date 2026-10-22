/** Label metode pelaksanaan. */
export const METODE_LABEL = { offline: 'Onsite', online: 'Online', hybrid: 'E-Beauty Contest' };

/** Opsi metode untuk Select. */
export const METODE_OPTIONS = Object.entries(METODE_LABEL).map(([value, label]) => ({ value, label }));

/** Label status pelaksanaan. */
export const STATUS_LABEL = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };

/** Opsi status pelaksanaan. */
export const STATUS_OPTIONS = Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }));

/** Label status kehadiran. */
export const PRESENSI_LABEL = { menunggu: 'Menunggu verifikasi', hadir: 'Hadir', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };

/** Nada warna badge kehadiran (kelas drc-status-tag--*). */
export const PRESENSI_TONE = { menunggu: 'warn', hadir: 'active', tidak_hadir: 'inactive', ditolak: 'danger' };

/** Opsi hasil verifikasi. */
export const VERIFIKASI_OPTIONS = [
  { value: 'hadir', label: 'Hadir' },
  { value: 'tidak_hadir', label: 'Tidak hadir' },
  { value: 'ditolak', label: 'Ditolak' },
];

/** Label jenis berkas. */
export const BERKAS_LABEL = { berita_acara: 'Berita acara', lampiran: 'Lampiran', materi: 'Lampiran', paparan: 'Bahan paparan', lainnya: 'Lainnya' };

/** Opsi jenis berkas. */
export const BERKAS_OPTIONS = Object.entries(BERKAS_LABEL).map(([value, label]) => ({ value, label }));

/** Label status kehadiran (fallback "Belum hadir" bila belum presensi). */
export function presensiLabel(status) {
  return status ? PRESENSI_LABEL[status] || status : 'Belum presensi';
}

/** Escape satu sel CSV. */
export function csvCell(v) {
  return `"${String(v ?? '').replace(/"/g, '""')}"`;
}

/** Susun CSV peserta (BOM UTF-8 agar terbaca Excel). */
export function pesertaToCsv(rows) {
  const head = ['Penyedia', 'NIB', 'Status kehadiran', 'Keterangan', 'Skor'].map(csvCell).join(',');
  const body = rows.map((r) => [r.vendor_nama, r.vendor_nib, presensiLabel(r.status), r.keterangan, r.skor].map(csvCell).join(','));
  return `\uFEFF${[head, ...body].join('\r\n')}`;
}

/** Status baris daftar: label, nada warna (drc-status-tag--*), ikon. Satu baris = satu sesi per penyedia. */
export const LIST_STATUS = {
  dijadwalkan: { label: 'Dijadwalkan', tone: 'info', icon: 'pi pi-calendar' },
  berlangsung: { label: 'Berlangsung', tone: 'warn', icon: 'pi pi-play-circle' },
  selesai: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
  dibatalkan: { label: 'Dibatalkan', tone: 'danger', icon: 'pi pi-times-circle' },
  belum: { label: 'Belum Dijadwalkan', tone: 'inactive', icon: 'pi pi-calendar-plus' },
};

/** Urutan status pada filter (status "belum" tidak ada lagi: sesi selalu per penyedia). */
export const LIST_STATUS_ORDER = ['dijadwalkan', 'berlangsung', 'selesai', 'dibatalkan'];

/** Kunci status baris daftar dari status sesi (kosong = belum dijadwalkan). */
export function listStatusKey(sesiStatus) {
  return sesiStatus && LIST_STATUS[sesiStatus] ? sesiStatus : 'belum';
}

/** Aksi jadwal/ruang kerja boleh: paket diumumkan dan sesi masih aktif (selaras aturan server). */
export function canSetupRow(paketStatus, sesiStatus) {
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? '')) && ['dijadwalkan', 'berlangsung'].includes(String(sesiStatus ?? ''));
}

/** Penyedia boleh mengirim kehadiran selama sesinya masih aktif. */
export function canKehadiranRow(sesiStatus) {
  return ['dijadwalkan', 'berlangsung'].includes(String(sesiStatus ?? ''));
}
