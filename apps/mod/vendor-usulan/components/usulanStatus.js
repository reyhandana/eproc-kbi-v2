/** Label status siklus usulan (bukan status operasional manajemen). */
export const USULAN_STATUS_LABEL = {
  draft: 'Draft',
  pending: 'Menunggu onboarding',
  rejected: 'Ditolak',
};

/** Nada badge. */
export const USULAN_STATUS_TONE = {
  draft: 'inactive',
  pending: 'warn',
  rejected: 'danger',
};

/** Ikon badge. */
export const USULAN_STATUS_ICON = {
  draft: 'pi pi-file',
  pending: 'pi pi-clock',
  rejected: 'pi pi-times-circle',
};

/** Urutan filter. */
export const USULAN_STATUS_ORDER = ['draft', 'pending', 'rejected'];

/** Label status. */
export function usulanStatusLabel(status) {
  return USULAN_STATUS_LABEL[status] || status || '—';
}

/** Boleh ubah. */
export function canEditUsulan(status) {
  return status === 'draft' || status === 'rejected';
}

/** Boleh ajukan. */
export function canSubmitUsulan(status) {
  return status === 'draft' || status === 'rejected';
}

/** Boleh hapus. */
export function canDeleteUsulan(status) {
  return status === 'draft';
}
