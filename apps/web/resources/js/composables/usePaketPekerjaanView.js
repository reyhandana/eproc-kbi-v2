import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail pengumuman paket (`paket-pekerjaan-view`).
 * @param {string} [fromModuleId]
 */
export function usePaketPekerjaanView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {unknown} row */
    function openPaketPekerjaanView(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(typeof row === 'string' ? row : (o.paket_id ?? '')).trim();
        if (!id) return;
        const judul = String(o.judul ?? o.paket_judul ?? '').trim() || 'Pengumuman';
        void modulesStore.openModule(
            { module_id: 'paket-pekerjaan-view', name: judul, icon: 'pi pi-megaphone' },
            false,
            {
                paket_id: id,
                judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openPaketPekerjaanView };
}
