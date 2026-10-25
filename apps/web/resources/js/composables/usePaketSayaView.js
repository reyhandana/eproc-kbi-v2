import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail keikutsertaan (`paket-saya-view`).
 * @param {string} [fromModuleId]
 */
export function usePaketSayaView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {unknown} row */
    function openPaketSayaView(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(typeof row === 'string' ? row : (o.paket_id ?? '')).trim();
        if (!id) return;
        const judul = String(o.paket_judul ?? o.judul ?? '').trim() || 'Paket Saya';
        void modulesStore.openModule(
            { module_id: 'paket-saya-view', name: judul, icon: 'pi pi-briefcase' },
            false,
            {
                paket_id: id,
                paket_judul: judul,
                paket_kode: o.paket_kode ?? null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openPaketSayaView };
}
