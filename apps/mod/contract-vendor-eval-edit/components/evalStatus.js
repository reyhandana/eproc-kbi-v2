/**
 * Label, nada, dan ikon status penilaian pada form skor.
 * Salinan lokal — modul form tidak mengimpor folder daftar.
 */
export const REVIEW_LABEL = {
  draft: 'Draf',
  submitted: 'Diajukan',
  under_review: 'Ditinjau',
  approved: 'Disetujui',
  finalized: 'Final',
};

export const REVIEW_TONE = {
  draft: 'inactive',
  submitted: 'warn',
  under_review: 'info',
  approved: 'active',
  finalized: 'info',
};

export const REVIEW_ICON = {
  draft: 'pi pi-file',
  submitted: 'pi pi-send',
  under_review: 'pi pi-eye',
  approved: 'pi pi-check',
  finalized: 'pi pi-lock',
};

export const KIND_LABEL = {
  milestone: 'Per tonggak',
  periodic: 'Berkala',
  final: 'Final',
};
