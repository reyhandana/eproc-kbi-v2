import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail sesi Aanwijzing (`stage-aanwijzing-view`) sebagai **modal** (hanya baca).
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process).
 * @returns {{ openStageAanwijzingView: (row: unknown) => void }}
 */
export function useStageAanwijzingView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka detail sesi. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ aanwijzing_id, paket_id?, paket_tahap_id?, paket_kode?, paket_judul? }`.
     */
    function openStageAanwijzingView(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const aid = String(o.aanwijzing_id ?? '').trim();
        if (!aid) return;
        const nomor = String(o.paket_kode ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'stage-aanwijzing-view',
                name: nomor ? `Detail Aanwijzing · ${nomor}` : 'Detail Aanwijzing',
                icon: 'pi pi-eye',
            },
            true,
            {
                aanwijzing_id: aid,
                ...(o.paket_id ? { paket_id: String(o.paket_id) } : {}),
                ...(o.paket_tahap_id ? { paket_tahap_id: String(o.paket_tahap_id) } : {}),
                paket_judul: String(o.paket_judul ?? '').trim() || null,
                paket_kode: nomor || null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
            { size: 'form', maximizable: true, width: 'min(88rem, 96vw)' },
        );
    }

    return { openStageAanwijzingView };
}
