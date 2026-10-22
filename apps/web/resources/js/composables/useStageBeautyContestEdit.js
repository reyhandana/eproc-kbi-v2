import { useModulesStore } from '@/stores/modules';

/**
 * Buka form setup sesi Beauty Contest (`stage-beauty-contest-edit`) sebagai **modal**.
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process).
 * @returns {{ openStageBeautyContestEdit: (row: unknown) => void }}
 */
export function useStageBeautyContestEdit(fromModuleId) {
  const modulesStore = useModulesStore();
  /** Modul yang membuka form. */
  const sourceModuleId = String(fromModuleId ?? '').trim();

  /**
   * @param {unknown} row `{ paket_tahap_id, beauty_contest_sesi_id?, paket_kode?, paket_judul? }`.
   * Tanpa `beauty_contest_sesi_id` = sesi baru; dengan id = ubah sesi aktif.
   */
  function openStageBeautyContestEdit(row) {
    const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
    const tahapId = String(o.paket_tahap_id ?? '').trim();
    const sesiId = String(o.beauty_contest_sesi_id ?? '').trim();
    if (!tahapId && !sesiId) return;
    const nomor = String(o.paket_kode ?? '').trim();
    const judul = String(o.paket_judul ?? '').trim() || 'Beauty Contest';

    void modulesStore.openModule(
      {
        module_id: 'stage-beauty-contest-edit',
        name: nomor ? `Setup Beauty Contest · ${nomor}` : 'Setup Beauty Contest',
        icon: 'pi pi-trophy',
      },
      true,
      {
        ...(o.paket_id ? { paket_id: String(o.paket_id) } : {}),
        ...(tahapId ? { paket_tahap_id: tahapId } : {}),
        ...(sesiId ? { beauty_contest_sesi_id: sesiId } : {}),
        paket_judul: judul,
        paket_kode: nomor || null,
        ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
      },
      false,
      { size: 'form', maximizable: true, width: 'min(56rem, 96vw)' },
    );
  }

  return { openStageBeautyContestEdit };
}
