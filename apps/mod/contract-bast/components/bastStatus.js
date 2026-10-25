/** Label status BAST untuk pengguna. */
export const BAST_LABEL = {
  draft: 'Draf',
  submitted: 'Diajukan',
  awaiting_approval: 'Menunggu pengesahan',
  approved: 'Disetujui',
  rejected: 'Ditolak',
  voided: 'Dibatalkan',
};

/** Nada warna badge BAST. */
export const BAST_TONE = {
  draft: 'inactive',
  submitted: 'warn',
  awaiting_approval: 'warn',
  approved: 'active',
  rejected: 'danger',
  voided: 'danger',
};

/** Ikon badge BAST. */
export const BAST_ICON = {
  draft: 'pi pi-file',
  submitted: 'pi pi-send',
  awaiting_approval: 'pi pi-clock',
  approved: 'pi pi-check-circle',
  rejected: 'pi pi-times-circle',
  voided: 'pi pi-ban',
};

/** Label status serah terima. */
export const HANDOVER_LABEL = {
  submitted: 'Diajukan',
  scheduled: 'Dijadwalkan',
  inspecting: 'Sedang diperiksa',
  accepted: 'Diterima',
  rectification_required: 'Perlu perbaikan',
  rejected: 'Ditolak',
};

/** Nada warna badge serah terima. */
export const HANDOVER_TONE = {
  submitted: 'info',
  scheduled: 'info',
  inspecting: 'warn',
  accepted: 'active',
  rectification_required: 'warn',
  rejected: 'danger',
};

/** Ikon badge serah terima. */
export const HANDOVER_ICON = {
  submitted: 'pi pi-send',
  scheduled: 'pi pi-calendar',
  inspecting: 'pi pi-search',
  accepted: 'pi pi-check-circle',
  rectification_required: 'pi pi-exclamation-triangle',
  rejected: 'pi pi-times-circle',
};

/** Label status temuan. */
export const FINDING_LABEL = {
  open: 'Terbuka',
  resolved: 'Selesai',
  waived: 'Pengecualian',
};

/** Nada warna badge temuan. */
export const FINDING_TONE = {
  open: 'warn',
  resolved: 'active',
  waived: 'inactive',
};

/** Ikon badge temuan. */
export const FINDING_ICON = {
  open: 'pi pi-exclamation-circle',
  resolved: 'pi pi-check',
  waived: 'pi pi-minus-circle',
};
