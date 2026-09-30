import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form entry penyedia (`vendor-edit`) sebagai panel/tab — tambah atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openVendorEdit: (row: { vendor_id?: unknown, vendor_nama?: unknown }) => void,
 *   openVendorCreate: (opts?: { title?: string }) => void,
 * }}
 */
export function useVendorEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Ubah penyedia yang sudah ada (tab baru per penyedia). */
    function openVendorEdit(row) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        if (!vendorId) return;
        const nama = String(row?.vendor_nama ?? '').trim() || 'Ubah penyedia';
        modulesStore.openModule(
            { module_id: 'vendor-edit', name: nama, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                vendor_id: vendorId,
                title: 'Ubah Penyedia',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Tambah penyedia baru. */
    function openVendorCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Tambah Penyedia';
        modulesStore.openModule(
            { module_id: 'vendor-edit', name: title, icon: 'pi pi-plus' },
            false,
            { mode: 'create', title, ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}) },
            true,
        );
    }

    return { openVendorCreate, openVendorEdit };
}
