import { useModulesStore } from '@/stores/modules';

/**
 * Buka penyusunan Berita Acara Aanwijzing (`stage-aanwijzing-ba`) sebagai **modal**.
 *
 * @param {string} [fromModuleId] Modul sumber (procurement-process / stage-aanwijzing-process).
 * @returns {{ openStageAanwijzingBa: (row: unknown) => void }}
 */
export function useStageAanwijzingBa(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka berita acara. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ aanwijzing_id, paket_id?, paket_tahap_id?, paket_kode?, paket_judul? }`.
     */
    function openStageAanwijzingBa(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const aid = String(o.aanwijzing_id ?? '').trim();
        if (!aid) return;
        const nomor = String(o.paket_kode ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'stage-aanwijzing-ba',
                name: nomor ? `Berita Acara · ${nomor}` : 'Berita Acara Aanwijzing',
                icon: 'pi pi-file-edit',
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
            { size: 'form', maximizable: true, width: 'min(56rem, 96vw)' },
        );
    }

    return { openStageAanwijzingBa };
}
