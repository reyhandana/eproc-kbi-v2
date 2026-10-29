/** Label status paket RUP untuk pengguna. */
export const STATUS_LABEL = {
  draft: 'Draft',
  dikirim: 'Dikirim',
};

/** Nada warna badge per status. */
export const STATUS_TONE = {
  draft: 'inactive',
  dikirim: 'active',
};

/** Ikon PrimeIcons di dalam badge status. */
export const STATUS_ICON = {
  draft: 'pi pi-file',
  dikirim: 'pi pi-send',
};

/** Urutan status untuk chip ringkasan/filter. */
export const STATUS_ORDER = ['draft', 'dikirim'];

/** Label status (fallback ke nilai mentah). */
export function statusLabel(status) {
  return STATUS_LABEL[status] || status || '—';
}

/** Boleh diubah. */
export function canEditStatus(status) {
  return status === 'draft';
}

/** Boleh dikirim (ajukan). */
export function canSubmitStatus(status) {
  return status === 'draft';
}

/** Boleh dihapus. */
export function canDeleteStatus(status) {
  return status === 'draft';
}

/** Boleh buat Purchase Request. */
export function canCreateRequestStatus(status) {
  return ['draft', 'dikirim'].includes(status);
}
