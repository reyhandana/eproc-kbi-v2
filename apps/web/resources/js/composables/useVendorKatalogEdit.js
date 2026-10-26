import { useModulesStore } from '@/stores/modules';

/**
 * Buka form tambah/ubah item katalog penyedia.
 * @param {string} [fromModuleId]
 */
export function useVendorKatalogEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {{ katalog_item_id?: unknown, katalog_item_nama?: unknown }} row */
    function openVendorKatalogEdit(row) {
        const id = String(row?.katalog_item_id ?? '').trim();
        if (!id) return;
        const nama = String(row?.katalog_item_nama ?? '').trim() || 'Ubah item katalog';
        modulesStore.openModule(
            { module_id: 'vendor-katalog-edit', name: nama, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                katalog_item_id: id,
                title: 'Ubah item katalog',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** @param {{ title?: string }} [opts] */
    function openVendorKatalogCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Tambah item katalog';
        modulesStore.openModule(
            { module_id: 'vendor-katalog-edit', name: title, icon: 'pi pi-plus' },
            false,
            {
                mode: 'create',
                title,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openVendorKatalogEdit, openVendorKatalogCreate };
}
