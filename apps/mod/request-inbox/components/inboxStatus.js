/** Label status inbox untuk pengguna. */
export const INBOX_STATUS_LABEL = {
  menunggu_review: 'Menunggu Review',
  siap_dikonsolidasi: 'Siap Dikonsolidasi',
  diproses: 'Dalam Pengadaan',
};

/** Nada warna badge per status inbox. */
export const INBOX_STATUS_TONE = {
  menunggu_review: 'warn',
  siap_dikonsolidasi: 'active',
  diproses: 'info',
};

/** Ikon PrimeIcons di dalam badge. */
export const INBOX_STATUS_ICON = {
  menunggu_review: 'pi pi-clock',
  siap_dikonsolidasi: 'pi pi-check-circle',
  diproses: 'pi pi-sync',
};

/** Urutan tab filter status. */
export const INBOX_STATUS_ORDER = ['menunggu_review', 'siap_dikonsolidasi', 'diproses'];

/** Label status (fallback nilai mentah). */
export function inboxStatusLabel(status) {
  return INBOX_STATUS_LABEL[status] || status || '—';
}

/** Boleh dicentang untuk buat draft ProcReq. */
export function canSelectRow(status) {
  return status === 'siap_dikonsolidasi';
}

/** Boleh ditandai siap dikonsolidasi. */
export function canMarkReady(status) {
  return status === 'menunggu_review';
}

/** Label prioritas tampilan. */
export function prioritasLabel(raw) {
  const v = String(raw ?? '').trim();
  if (!v) return '—';
  const map = {
    tinggi: 'Tinggi',
    sedang: 'Sedang',
    rendah: 'Rendah',
    normal: 'Normal',
    mendesak: 'Mendesak',
    'sangat mendesak': 'Sangat Mendesak',
  };
  return map[v.toLowerCase()] || v;
}

/** Nada warna prioritas. */
export function prioritasTone(raw) {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'tinggi' || v === 'sangat mendesak' || v === 'mendesak') return 'warn';
  return 'inactive';
}
