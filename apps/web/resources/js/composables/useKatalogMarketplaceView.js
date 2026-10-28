import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail produk marketplace.
 * @param {string} [fromModuleId]
 */
export function useKatalogMarketplaceView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {{ katalog_item_id?: unknown, katalog_item_nama?: unknown }} row */
    function openKatalogMarketplaceView(row) {
        const id = String(row?.katalog_item_id ?? '').trim();
        if (!id) return;
        const nama = String(row?.katalog_item_nama ?? '').trim() || 'Detail produk';
        modulesStore.openModule(
            { module_id: 'katalog-marketplace-view', name: nama, icon: 'pi pi-eye' },
            false,
            {
                katalog_item_id: id,
                title: nama,
                ...(String(row?.user_jabatan_id ?? '').trim()
                    ? { user_jabatan_id: String(row.user_jabatan_id).trim() }
                    : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openKatalogMarketplaceView };
}
