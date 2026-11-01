/**
 * Status penyedia di UI dibedakan:
 * - Status vendor (operasional, ditampilkan): aktif | nonaktif | blacklist
 * - Status data (siklus verifikasi, tidak ditampilkan di badge): draft | pending | rejected
 * Nilai DB tetap `vendor_status` (satu kolom); tampilan memetakan ke status operasional.
 */

/** Status data (verifikasi/onboarding) — tidak ditampilkan sebagai badge. */
export const DATA_STATUSES = ['draft', 'pending', 'rejected'];

/** Status operasional yang ditampilkan di daftar/detail. */
export const OPERATIONAL_ORDER = ['active', 'deactivated', 'blacklisted'];

/** Label status operasional untuk pengguna. */
export const STATUS_LABEL = {
  active: 'Aktif',
  deactivated: 'Nonaktif',
  blacklisted: 'Blacklist',
  onboarding: 'Onboarding',
  draft: 'Onboarding',
  pending: 'Proses Verifikasi',
};

/** Nada warna badge per status operasional. */
export const STATUS_TONE = {
  active: 'active',
  deactivated: 'inactive',
  blacklisted: 'danger',
  pending: 'warn',
};

/** Ikon PrimeIcons di dalam badge status operasional. */
export const STATUS_ICON = {
  active: 'pi pi-check-circle',
  deactivated: 'pi pi-minus-circle',
  blacklisted: 'pi pi-ban',
  pending: 'pi pi-clock',
};

/** Urutan filter status (hanya operasional). */
export const STATUS_ORDER = OPERATIONAL_ORDER;

/**
 * Petakan vendor_status DB → status operasional untuk tampilan.
 * Di Manajemen Vendor hanya active/deactivated/blacklisted; nilai lain dipetakan ke Nonaktif.
 */
export function toOperationalStatus(status) {
  const s = String(status ?? '').trim();
  if (s === 'active') return 'active';
  if (s === 'blacklisted') return 'blacklisted';
  if (s === 'pending') return 'pending';
  return 'deactivated';
}

/** Label status operasional (dari nilai DB atau sudah operasional). */
export function statusLabel(status) {
  const op = OPERATIONAL_ORDER.includes(status) ? status : toOperationalStatus(status);
  return STATUS_LABEL[op] || status || '—';
}

/** Boleh diubah: draft/ditolak semua; aktif hanya role internal (selaras server). */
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

/** Nilai filter operasional → daftar vendor_status DB (untuk API). Manajemen: Nonaktif = deactivated saja. */
export function expandOperationalFilter(filterValue) {
  const v = String(filterValue ?? '').trim();
  if (v === '' || v === 'semua') return null;
  if (v === 'active') return ['active'];
  if (v === 'blacklisted') return ['blacklisted'];
  if (v === 'pending') return ['pending'];
  if (v === 'deactivated' || v === 'nonaktif') {
    return ['deactivated'];
  }
  return [v];
}
