/** Label status termin. */
export const TERM_LABEL = {
  scheduled: 'Terjadwal',
  eligible: 'Siap ditagih',
  invoiced: 'Tertagih',
  partially_paid: 'Dibayar sebagian',
  paid: 'Lunas',
  on_hold: 'Ditahan',
};

/** Nada warna badge termin. */
export const TERM_TONE = {
  scheduled: 'inactive',
  eligible: 'info',
  invoiced: 'warn',
  partially_paid: 'info',
  paid: 'active',
  on_hold: 'danger',
};

/** Ikon badge termin. */
export const TERM_ICON = {
  scheduled: 'pi pi-calendar',
  eligible: 'pi pi-check',
  invoiced: 'pi pi-file',
  partially_paid: 'pi pi-wallet',
  paid: 'pi pi-check-circle',
  on_hold: 'pi pi-pause',
};

/** Label status tagihan. */
export const INVOICE_LABEL = {
  draft: 'Draf',
  submitted: 'Diajukan',
  under_review: 'Sedang ditinjau',
  revision_required: 'Perlu revisi',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  cancelled: 'Dibatalkan',
};

/** Nada warna badge tagihan. */
export const INVOICE_TONE = {
  draft: 'inactive',
  submitted: 'warn',
  under_review: 'info',
  revision_required: 'danger',
  approved: 'active',
  rejected: 'danger',
  cancelled: 'inactive',
};

/** Ikon badge tagihan. */
export const INVOICE_ICON = {
  draft: 'pi pi-file',
  submitted: 'pi pi-send',
  under_review: 'pi pi-search',
  revision_required: 'pi pi-exclamation-triangle',
  approved: 'pi pi-check-circle',
  rejected: 'pi pi-times-circle',
  cancelled: 'pi pi-ban',
};

/** Label status pembayaran. */
export const PAYMENT_LABEL = {
  pending: 'Menunggu',
  processing: 'Diproses',
  paid: 'Lunas',
  failed: 'Gagal',
  reversed: 'Dibatalkan',
};

/** Nada warna badge pembayaran. */
export const PAYMENT_TONE = {
  pending: 'inactive',
  processing: 'info',
  paid: 'active',
  failed: 'danger',
  reversed: 'warn',
};

/** Ikon badge pembayaran. */
export const PAYMENT_ICON = {
  pending: 'pi pi-clock',
  processing: 'pi pi-sync',
  paid: 'pi pi-check-circle',
  failed: 'pi pi-times-circle',
  reversed: 'pi pi-undo',
};

/** Label jenis termin. */
export const TERM_TYPE_LABEL = {
  advance: 'Uang muka',
  term: 'Termin',
  retention: 'Retensi',
  other: 'Lainnya',
};

/** Label jenis syarat. */
export const REQUIREMENT_LABEL = {
  manual: 'Manual',
  milestone: 'Milestone',
  progress: 'Progres',
  bast: 'BAST',
  document: 'Dokumen',
};
