/** Status baris daftar: label, nada warna (drc-status-tag--*), ikon. `belum` = belum ada negosiasi. */
export const LIST_STATUS = {
  belum: { label: 'Belum Dinegosiasi', tone: 'inactive', icon: 'pi pi-clock' },
  berlangsung: { label: 'Berlangsung', tone: 'warn', icon: 'pi pi-play-circle' },
  selesai: { label: 'BA Diajukan', tone: 'active', icon: 'pi pi-check-circle' },
};

/** Urutan status pada filter. */
export const LIST_STATUS_ORDER = ['belum', 'berlangsung', 'selesai'];

/** Kunci status baris daftar (kosong = belum dinegosiasi). */
export function listStatusKey(status) {
  return status && LIST_STATUS[status] ? status : 'belum';
}

/** Paket sudah diumumkan dan belum selesai/dibatalkan (negosiasi hanya boleh saat itu). */
export function paketAktif(paketStatus) {
  return ['published', 'berjalan', 'evaluasi'].includes(String(paketStatus ?? ''));
}
