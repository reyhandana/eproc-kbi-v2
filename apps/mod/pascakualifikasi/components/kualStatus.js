/** Nama tahap untuk teks antarmuka (modul ini melayani satu tahap). */
export const KODE = 'pascakualifikasi';
export const KODE_LABEL = 'Pascakualifikasi';

/** Status baris daftar: label, nada warna (drc-status-tag--*), ikon. `belum` = pengaturan belum dibuat. */
export const LIST_STATUS = {
  belum: { label: 'Belum Diatur', tone: 'inactive', icon: 'pi pi-cog' },
  draft: { label: 'Draf', tone: 'info', icon: 'pi pi-pencil' },
  berjalan: { label: 'Berjalan', tone: 'warn', icon: 'pi pi-play-circle' },
  selesai: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
};

/** Urutan status pada filter. */
export const LIST_STATUS_ORDER = ['belum', 'draft', 'berjalan', 'selesai'];

/** Opsi status pengaturan (tanpa "belum"). */
export const STATUS_OPTIONS = ['draft', 'berjalan', 'selesai'].map((value) => ({ value, label: LIST_STATUS[value].label }));

/** Kunci status baris daftar dari status penilaian (kosong = belum diatur). */
export function listStatusKey(status) {
  return status && LIST_STATUS[status] ? status : 'belum';
}

/** Label, nada, dan ikon keputusan penyedia. */
export const HASIL = {
  menunggu: { label: 'Menunggu keputusan', tone: 'warn', icon: 'pi pi-clock' },
  lolos: { label: 'Lolos', tone: 'active', icon: 'pi pi-check-circle' },
  gugur: { label: 'Tidak lolos', tone: 'danger', icon: 'pi pi-times-circle' },
};

/** Opsi keputusan pada dialog. */
export const HASIL_OPTIONS = [
  { value: 'lolos', label: 'Lolos' },
  { value: 'gugur', label: 'Tidak lolos' },
  { value: 'menunggu', label: 'Batalkan keputusan (menunggu)' },
];

/** Pengaturan boleh dibuat/diubah: paket diumumkan dan penilaian belum selesai (selaras aturan server). */
export function canSetupRow(paketStatus, status) {
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? '')) && status !== 'selesai';
}

/** Penilaian boleh diubah: pengaturan ada dan belum selesai. */
export function canNilai(status) {
  return !!status && status !== 'selesai';
}

/** Penyedia boleh mengunggah dokumen hanya saat penilaian berjalan. */
export function canUnggah(status) {
  return status === 'berjalan';
}

/** Skor akhir: rata-rata berbobot bila ada bobot > 0, selain itu rata-rata biasa; kosong → null. */
export function hitungSkor(rows) {
  if (!rows.length) return null;
  const bobotOf = (r) => (r.bobot != null && Number(r.bobot) > 0 ? Number(r.bobot) : 0);
  const total = rows.reduce((a, r) => a + bobotOf(r), 0);
  const v = total > 0 ? rows.reduce((a, r) => a + Number(r.nilai) * bobotOf(r), 0) / total : rows.reduce((a, r) => a + Number(r.nilai), 0) / rows.length;
  return Math.round(v * 100) / 100;
}

/** Saran keputusan dari skor dan ambang lulus. */
export function sarankanHasil(skor, grade) {
  if (skor == null) return 'menunggu';
  return Number(skor) >= Number(grade) ? 'lolos' : 'gugur';
}
