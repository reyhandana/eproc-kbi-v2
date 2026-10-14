/** Status baris daftar: label, nada warna (drc-status-tag--*), ikon. `belum` = belum ada penilaian. */
export const LIST_STATUS = {
  belum: { label: 'Belum Dinilai', tone: 'inactive', icon: 'pi pi-clock' },
  draf: { label: 'Draf', tone: 'warn', icon: 'pi pi-pencil' },
  final: { label: 'Final', tone: 'active', icon: 'pi pi-lock' },
};

/** Urutan status pada filter. */
export const LIST_STATUS_ORDER = ['belum', 'draf', 'final'];

/** Kunci status baris daftar dari status penilaian (kosong = belum dinilai). */
export function listStatusKey(status) {
  return status && LIST_STATUS[status] ? status : 'belum';
}

/** Paket sudah diumumkan dan belum selesai/dibatalkan (penilaian hanya boleh saat itu). */
export function paketAktif(paketStatus) {
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? ''));
}

/** Aksi nilai tersedia: paket aktif dan penilaian belum final (selaras aturan server). */
export function canNilaiRow(paketStatus, status) {
  return paketAktif(paketStatus) && status !== 'final';
}
