/** Label status kontrak untuk pengguna. */
export const KONTRAK_LABEL = { draft: 'Draf', berjalan: 'Berjalan', selesai: 'Selesai', dibatalkan: 'Dibatalkan' };

/** Nada warna pil status kontrak (kelas drc-status-tag--*). */
export const KONTRAK_TONE = { draft: 'warn', berjalan: 'info', selesai: 'active', dibatalkan: 'danger' };

/** Label status PO/SPK. */
export const PO_LABEL = { draft: 'Draf', issued: 'Diterbitkan', aktif: 'Aktif', selesai: 'Selesai' };

/** Nada warna pil status PO/SPK. */
export const PO_TONE = { draft: 'warn', issued: 'info', aktif: 'active', selesai: 'active' };

/** Opsi status PO/SPK untuk Select. */
export const PO_OPTIONS = Object.entries(PO_LABEL).map(([value, label]) => ({ value, label }));

/** Label tipe dokumen SPK. */
export const TIPE_LABEL = { draft: 'Draf', revisi: 'Revisi', addendum: 'Addendum' };

/** Opsi tipe dokumen SPK. */
export const TIPE_OPTIONS = Object.entries(TIPE_LABEL).map(([value, label]) => ({ value, label }));
