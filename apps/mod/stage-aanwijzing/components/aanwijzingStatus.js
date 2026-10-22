/** Label status & metode aanwijzing untuk daftar. */
export const METODE_LABEL = { offline: 'Tatap muka', online: 'Daring', hybrid: 'Campuran (tatap muka + daring)' };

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
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? '')) && !['selesai', 'berlangsung'].includes(String(aanwijzingStatus ?? ''));
}
