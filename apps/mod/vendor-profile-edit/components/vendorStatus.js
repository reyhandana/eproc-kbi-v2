/**
 * Status penyedia di UI: hanya operasional (Aktif / Nonaktif / Blacklist).
 * Status data (draft/pending/rejected) dipetakan ke Nonaktif — tidak ditampilkan terpisah.
 */

/** Status operasional yang ditampilkan. */
export const OPERATIONAL_ORDER = ['active', 'deactivated', 'blacklisted'];

/** Label status operasional. */
export const STATUS_LABEL = {
  active: 'Aktif',
  deactivated: 'Nonaktif',
  blacklisted: 'Blacklist',
};

/** Nada warna badge. */
export const STATUS_TONE = {
  active: 'active',
  deactivated: 'inactive',
  blacklisted: 'danger',
};

/** Ikon badge. */
export const STATUS_ICON = {
  active: 'pi pi-check-circle',
  deactivated: 'pi pi-minus-circle',
  blacklisted: 'pi pi-ban',
};

/** Urutan filter (bila dipakai). */
export const STATUS_ORDER = OPERATIONAL_ORDER;

/** Petakan vendor_status DB → operasional. */
export function toOperationalStatus(status) {
  const s = String(status ?? '').trim();
  if (s === 'active') return 'active';
  if (s === 'blacklisted') return 'blacklisted';
  return 'deactivated';
}

/** Label status operasional. */
export function statusLabel(status) {
  const op = OPERATIONAL_ORDER.includes(status) ? status : toOperationalStatus(status);
  return STATUS_LABEL[op] || status || '—';
}

/** Boleh diubah: draft/ditolak semua; aktif hanya role internal. */
export function canEditStatus(status, internal = true) {
  return ['draft', 'rejected'].includes(status) || (status === 'active' && internal);
}

/** Boleh diajukan (ulang) untuk verifikasi. */
export function canSubmitStatus(status) {
  return ['draft', 'rejected'].includes(status);
}

/** Boleh dihapus (hanya draft). */
export function canDeleteStatus(status) {
  return status === 'draft';
}
