import { useModulesStore } from '@/stores/modules';

/**
 * Buka ruang kerja Beauty Contest (`stage-beauty-contest-process`) sebagai tab panel.
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process).
 * @returns {{ openStageBeautyContestProcess: (row: unknown) => void }}
 */
export function useStageBeautyContestProcess(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka process. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ beauty_contest_sesi_id, paket_id?, paket_tahap_id?, paket_kode?, paket_judul? }`.
     */
    function openStageBeautyContestProcess(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const sesiId = String(o.beauty_contest_sesi_id ?? '').trim();
        const id = String(o.paket_id ?? '').trim();
        if (!sesiId) return;
        const judul = String(o.paket_judul ?? '').trim() || 'Beauty Contest';
        const nomor = String(o.paket_kode ?? '').trim();
        const tahapId = String(o.paket_tahap_id ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'stage-beauty-contest-process',
                name: nomor ? `Beauty Contest · ${nomor}` : 'Beauty Contest',
                icon: 'pi pi-desktop',
            },
            false,
            {
                beauty_contest_sesi_id: sesiId,
                ...(id ? { paket_id: id } : {}),
                ...(tahapId ? { paket_tahap_id: tahapId } : {}),
                paket_judul: judul,
                paket_kode: nomor || null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openStageBeautyContestProcess };
}
