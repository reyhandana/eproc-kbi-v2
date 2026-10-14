/** Label metode pelaksanaan. */
export const METODE_LABEL = { offline: 'Tatap muka', online: 'Daring', hybrid: 'Campuran (tatap muka + daring)' };

/** Opsi metode untuk Select. */
export const METODE_OPTIONS = Object.entries(METODE_LABEL).map(([value, label]) => ({ value, label }));

/** Label status pelaksanaan. */
export const STATUS_LABEL = { dijadwalkan: 'Dijadwalkan', berlangsung: 'Berlangsung', selesai: 'Selesai' };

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
export const BERKAS_LABEL = { berita_acara: 'Berita acara', materi: 'Materi', notulen: 'Notulen', lainnya: 'Lainnya' };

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

/** Susun CSV forum (BOM UTF-8 agar terbaca Excel). */
export function forumToCsv(rows) {
  const head = ['Penyedia', 'Pertanyaan', 'Jawaban', 'Dijawab pada', 'Final'].map(csvCell).join(',');
  const body = rows.map((r) => [r.vendor_nama, r.aanwijzing_pertanyaan, r.aanwijzing_jawaban, r.aanwijzing_dijawab_pada, r.aanwijzing_final ? 'Ya' : 'Tidak'].map(csvCell).join(','));
  return `﻿${[head, ...body].join('\r\n')}`;
}

/** Status baris daftar: label, nada warna (drc-status-tag--*), ikon. `belum` = jadwal belum dibuat. */
export const LIST_STATUS = {
  belum: { label: 'Belum Dijadwalkan', tone: 'inactive', icon: 'pi pi-calendar-plus' },
  dijadwalkan: { label: 'Dijadwalkan', tone: 'info', icon: 'pi pi-calendar' },
  berlangsung: { label: 'Berlangsung', tone: 'warn', icon: 'pi pi-play-circle' },
  selesai: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
};

/** Urutan status pada filter. */
export const LIST_STATUS_ORDER = ['belum', 'dijadwalkan', 'berlangsung', 'selesai'];

/** Kunci status baris daftar dari status aanwijzing (kosong = belum dijadwalkan). */
export function listStatusKey(aanwijzingStatus) {
  return aanwijzingStatus && LIST_STATUS[aanwijzingStatus] ? aanwijzingStatus : 'belum';
}

/** Aksi jadwal boleh: paket diumumkan dan aanwijzing belum selesai (selaras aturan server). */
export function canSetupRow(paketStatus, aanwijzingStatus) {
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? '')) && aanwijzingStatus !== 'selesai';
}
