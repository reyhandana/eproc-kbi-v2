/** Option API modul ini. */
export const KODE = 'lelang';

/** Status baris daftar: label, nada warna (drc-status-tag--*), ikon. `belum` = konfigurasi belum dibuat. */
export const LIST_STATUS = {
  belum: { label: 'Belum Dikonfigurasi', tone: 'inactive', icon: 'pi pi-cog' },
  scheduled: { label: 'Terjadwal', tone: 'info', icon: 'pi pi-calendar' },
  ongoing: { label: 'Berjalan', tone: 'warn', icon: 'pi pi-play-circle' },
  closed: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
};

/** Urutan status pada filter. */
export const LIST_STATUS_ORDER = ['belum', 'scheduled', 'ongoing', 'closed'];

/** Kunci status baris daftar (kosong = belum dikonfigurasi). */
export function listStatusKey(status) {
  return status && LIST_STATUS[status] ? status : 'belum';
}

/** Label format lelang. */
export const FORMAT_LABEL = { english: 'English (harga turun terbuka)', japanese: 'Japanese', sealed_bid: 'Sealed bid', vickrey: 'Vickrey' };
export const FORMAT_OPTIONS = Object.entries(FORMAT_LABEL).map(([value, label]) => ({ value, label }));

/** Tipe penurunan minimal. */
export const PENURUNAN_OPTIONS = [{ value: 'nominal', label: 'Nominal (Rp)' }, { value: 'persentase', label: 'Persentase (%)' }];

/** Mode visibilitas leaderboard bagi penyedia. */
export const VISIBILITAS_LABEL = { harga_penuh: 'Harga penuh terlihat', rank_saja: 'Peringkat saja', anonim: 'Peringkat, peserta anonim' };
export const VISIBILITAS_OPTIONS = Object.entries(VISIBILITAS_LABEL).map(([value, label]) => ({ value, label }));

/** Paket sudah diumumkan dan belum selesai/dibatalkan (konfigurasi hanya boleh saat itu). */
export function paketAktif(paketStatus) {
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? ''));
}

/** Konfigurasi boleh dibuat/diubah: paket aktif dan lelang belum ada atau masih terjadwal. */
export function canKonfigurasiRow(paketStatus, status) {
  return paketAktif(paketStatus) && (!status || status === 'scheduled');
}

/** Sisa waktu "hh:mm:ss" dari milidetik (≤ 0 → "00:00:00"). */
export function formatSisa(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const p = (n) => String(n).padStart(2, '0');
  return `${p(Math.floor(total / 3600))}:${p(Math.floor((total % 3600) / 60))}:${p(total % 60)}`;
}
