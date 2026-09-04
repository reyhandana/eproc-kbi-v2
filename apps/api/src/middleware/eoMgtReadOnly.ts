/**
 * BR-07 / Plan 16: grup eo-mgt (Manajemen) hanya operasi baca — tolak mutasi di dispatcher.
 */

/** Grup RBAC Manajemen — hanya monitoring (lihat 06_assign_eo_sm_rbac.sql). */
export const EO_MGT_GROUP_ID = 'eo-mgt';

/**
 * action_id yang diizinkan untuk eo-mgt (read / preview / ekspor).
 * Semua action lain pada modul manapun ditolak meskipun RBAC salah assign.
 */
const EO_MGT_READ_ACTION_IDS = new Set([
  'data_list',
  'stats_summary',
  'search_advanced',
  'print_preview',
  'export_rekap',
  'surat_detail',
  'surat_view',
  'surat_file_preview',
  'dispo_tree',
  'dispo_init',
  'surat_context',
  'qr_resolve',
  'config_get',
  'nomor_list',
  'nomor_preview',
  'laporan_detail',
  'picklist_instansi',
  'jabatan_tree',
  'terdispo_list',
  'picklist_terdispo',
]);

/**
 * Blokir request mutasi bila sesi aktif memakai grup eo-mgt.
 * @throws Error dengan prefix ERR_RBAC_403
 */
export function assertEoMgtReadOnly(
  activeGroupId: string | null | undefined,
  option: string,
  action: string,
): void {
  if (activeGroupId !== EO_MGT_GROUP_ID) {
    return;
  }
  const actionId = `${option}_${action}`;
  if (EO_MGT_READ_ACTION_IDS.has(actionId)) {
    return;
  }
  throw new Error(
    'ERR_RBAC_403: Grup Manajemen (eo-mgt) hanya diizinkan mengakses data (read-only).',
  );
}
