import { useModulesStore } from '@/stores/modules';

/**
 * Buka form setup tahap Aanwijzing (`stage-aanwijzing-edit`) sebagai **modal** (bukan tab).
 *
 * @param {string} [fromModuleId] Modul sumber (biasanya procurement-process).
 * @returns {{ openStageAanwijzingEdit: (row: unknown) => void }}
 */
export function useStageAanwijzingEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row `{ paket_id, paket_tahap_id?, paket_kode?, paket_judul? }` atau UUID paket.
     */
    function openStageAanwijzingEdit(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(typeof row === 'string' ? row : (o.paket_id ?? o.id ?? '')).trim();
        if (!id) return;
        const judul = String(o.paket_judul ?? '').trim() || 'Aanwijzing';
        const nomor = String(o.paket_kode ?? '').trim();
        const tahapId = String(o.paket_tahap_id ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'stage-aanwijzing-edit',
                name: nomor ? `Setup Aanwijzing · ${nomor}` : 'Setup Aanwijzing',
                icon: 'pi pi-comments',
            },
            true,
            {
                paket_id: id,
                ...(tahapId ? { paket_tahap_id: tahapId } : {}),
                paket_judul: judul,
                paket_kode: nomor || null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
            { size: 'form', maximizable: true, width: 'min(56rem, 96vw)' },
        );
    }

    return { openStageAanwijzingEdit };
}
