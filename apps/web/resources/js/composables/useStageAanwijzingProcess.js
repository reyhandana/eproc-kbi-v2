import { useModulesStore } from '@/stores/modules';

/**
 * Buka ruang kerja E-Aanwijzing (`stage-aanwijzing-process`) sebagai tab panel.
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process).
 * @returns {{ openStageAanwijzingProcess: (row: unknown) => void }}
 */
export function useStageAanwijzingProcess(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka process. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ paket_id, paket_tahap_id?, paket_kode?, paket_judul? }` atau UUID paket.
     */
    function openStageAanwijzingProcess(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(typeof row === 'string' ? row : (o.paket_id ?? o.id ?? '')).trim();
        if (!id) return;
        const judul = String(o.paket_judul ?? '').trim() || 'E-Aanwijzing';
        const nomor = String(o.paket_kode ?? '').trim();
        const tahapId = String(o.paket_tahap_id ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'stage-aanwijzing-process',
                name: nomor ? `E-Aanwijzing · ${nomor}` : 'E-Aanwijzing',
                icon: 'pi pi-desktop',
            },
            false,
            {
                paket_id: id,
                ...(tahapId ? { paket_tahap_id: tahapId } : {}),
                paket_judul: judul,
                paket_kode: nomor || null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openStageAanwijzingProcess };
}
