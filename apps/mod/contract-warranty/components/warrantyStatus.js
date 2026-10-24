/**
 * Label, nada, dan ikon status garansi, klaim, serta retensi.
 */
export const WARRANTY_LABEL = {
  active: 'Berjalan',
  expired: 'Berakhir',
  closed: 'Ditutup',
};

export const WARRANTY_TONE = {
  active: 'info',
  expired: 'warn',
  closed: 'inactive',
};

export const WARRANTY_ICON = {
  active: 'pi pi-shield',
  expired: 'pi pi-clock',
  closed: 'pi pi-lock',
};

export const CLAIM_LABEL = {
  submitted: 'Diajukan',
  in_progress: 'Ditangani',
  resolved: 'Selesai',
  rejected: 'Ditolak',
};

export const CLAIM_TONE = {
  submitted: 'warn',
  in_progress: 'info',
  resolved: 'active',
  rejected: 'danger',
};

export const CLAIM_ICON = {
  submitted: 'pi pi-inbox',
  in_progress: 'pi pi-wrench',
  resolved: 'pi pi-check',
  rejected: 'pi pi-times',
};

export const RETENTION_LABEL = {
  none: 'Tidak ada',
  held: 'Ditahan',
  released: 'Dilepas',
};

export const RETENTION_TONE = {
  none: 'inactive',
  held: 'warn',
  released: 'active',
};

export const RETENTION_ICON = {
  none: 'pi pi-minus',
  held: 'pi pi-lock',
  released: 'pi pi-unlock',
};
