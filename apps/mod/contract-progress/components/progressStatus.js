/** Label status milestone untuk pengguna. */
export const MILESTONE_LABEL = {
  not_started: 'Belum mulai',
  in_progress: 'Berjalan',
  awaiting_verification: 'Menunggu verifikasi',
  revision_required: 'Perlu revisi',
  verified: 'Terverifikasi',
  completed: 'Selesai',
};

/** Nada warna badge milestone. */
export const MILESTONE_TONE = {
  not_started: 'inactive',
  in_progress: 'info',
  awaiting_verification: 'warn',
  revision_required: 'danger',
  verified: 'active',
  completed: 'active',
};

/** Ikon badge milestone. */
export const MILESTONE_ICON = {
  not_started: 'pi pi-circle',
  in_progress: 'pi pi-play',
  awaiting_verification: 'pi pi-clock',
  revision_required: 'pi pi-exclamation-triangle',
  verified: 'pi pi-check',
  completed: 'pi pi-flag',
};

/** Label status laporan progres. */
export const REPORT_LABEL = {
  draft: 'Draf',
  submitted: 'Diajukan',
  under_review: 'Sedang ditinjau',
  revision_required: 'Perlu revisi',
  approved: 'Disahkan',
  rejected: 'Ditolak',
};

/** Nada warna badge laporan. */
export const REPORT_TONE = {
  draft: 'inactive',
  submitted: 'warn',
  under_review: 'info',
  revision_required: 'danger',
  approved: 'active',
  rejected: 'danger',
};

/** Ikon badge laporan. */
export const REPORT_ICON = {
  draft: 'pi pi-file',
  submitted: 'pi pi-send',
  under_review: 'pi pi-search',
  revision_required: 'pi pi-exclamation-triangle',
  approved: 'pi pi-check-circle',
  rejected: 'pi pi-times-circle',
};

/** Label keputusan verifikasi. */
export const DECISION_LABEL = {
  accepted: 'Diterima',
  partial: 'Diterima sebagian',
  revision_required: 'Diminta revisi',
  rejected: 'Ditolak',
};

/** Teks status milestone. */
export function milestoneStatusLabel(status) {
  return MILESTONE_LABEL[status] || '—';
}

/** Teks status laporan. */
export function reportStatusLabel(status) {
  return REPORT_LABEL[status] || '—';
}

/** Teks keputusan verifikasi. */
export function decisionLabel(status) {
  return DECISION_LABEL[status] || '—';
}
