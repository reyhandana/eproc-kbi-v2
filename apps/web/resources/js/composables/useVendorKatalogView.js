import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail item katalog penyedia.
 * @param {string} [fromModuleId]
 */
export function useVendorKatalogView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {{ katalog_item_id?: unknown, katalog_item_nama?: unknown }} row */
    function openVendorKatalogView(row) {
        const id = String(row?.katalog_item_id ?? '').trim();
        if (!id) return;
        const nama = String(row?.katalog_item_nama ?? '').trim() || 'Detail katalog';
        modulesStore.openModule(
            { module_id: 'vendor-katalog-view', name: nama, icon: 'pi pi-eye' },
            false,
            {
                katalog_item_id: id,
                title: nama,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openVendorKatalogView };
}
