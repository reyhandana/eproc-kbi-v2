/**
 * Label / nada warna status tahap & pengumuman untuk daftar stage-pengumuman.
 */

/** Status paket_tahap. */
export const TAHAP_STATUS = {
  pending: { label: 'Menunggu', tone: 'inactive', icon: 'pi pi-clock' },
  ongoing: { label: 'Berlangsung', tone: 'warn', icon: 'pi pi-play' },
  closed: { label: 'Selesai', tone: 'active', icon: 'pi pi-check-circle' },
  skipped: { label: 'Dilewati', tone: 'inactive', icon: 'pi pi-minus-circle' },
};

/** Status paket_pengumuman (+ belum = belum ada baris). */
export const PENG_STATUS = {
  belum: { label: 'Belum dibuat', tone: 'inactive', icon: 'pi pi-file' },
  draf: { label: 'Draf', tone: 'info', icon: 'pi pi-pencil' },
  diterbitkan: { label: 'Diterbitkan', tone: 'active', icon: 'pi pi-megaphone' },
  ditarik: { label: 'Ditarik', tone: 'danger', icon: 'pi pi-ban' },
};

/** Urutan filter / kartu. */
export const TAHAP_ORDER = ['pending', 'ongoing', 'closed', 'skipped'];
export const PENG_ORDER = ['belum', 'draf', 'diterbitkan', 'ditarik'];

/**
 * @param {string|null|undefined} status
 * @returns {keyof typeof TAHAP_STATUS}
 */
export function tahapKey(status) {
  const k = String(status ?? '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(TAHAP_STATUS, k) ? k : 'pending';
}

/**
 * @param {string|null|undefined} status null/kosong = belum
 * @returns {keyof typeof PENG_STATUS}
 */
export function pengKey(status) {
  const k = String(status ?? '').trim().toLowerCase();
  if (!k) return 'belum';
  return Object.prototype.hasOwnProperty.call(PENG_STATUS, k) ? k : 'belum';
}
