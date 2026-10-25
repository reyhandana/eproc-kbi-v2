import { useModulesStore } from '@/stores/modules';

/**
 * Buka wizard Apply (`paket-pekerjaan-edit`).
 * @param {string} [fromModuleId]
 */
export function usePaketPekerjaanEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {unknown} row */
    function openPaketPekerjaanEdit(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(typeof row === 'string' ? row : (o.paket_id ?? '')).trim();
        if (!id) return;
        const judul = String(o.judul ?? o.paket_judul ?? '').trim() || 'Apply';
        void modulesStore.openModule(
            { module_id: 'paket-pekerjaan-edit', name: `Apply · ${judul}`, icon: 'pi pi-send' },
            false,
            {
                paket_id: id,
                judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openPaketPekerjaanEdit };
}
