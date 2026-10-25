import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form usulan penyedia (`vendor-usulan-edit`) sebagai panel/tab.
 *
 * @param {string} [fromModuleId] Modul sumber di payload.
 */
export function useVendorUsulanEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Ubah usulan yang sudah ada. */
    function openUsulanEdit(row) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        if (!vendorId) return;
        const nama = String(row?.vendor_nama ?? '').trim() || 'Ubah usulan';
        modulesStore.openModule(
            { module_id: 'vendor-usulan-edit', name: nama, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                vendor_id: vendorId,
                title: 'Ubah Usulan Vendor',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Tambah usulan baru. */
    function openUsulanCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Usulan Vendor';
        modulesStore.openModule(
            { module_id: 'vendor-usulan-edit', name: title, icon: 'pi pi-plus' },
            false,
            { mode: 'create', title, ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}) },
            true,
        );
    }

    return { openUsulanCreate, openUsulanEdit };
}
