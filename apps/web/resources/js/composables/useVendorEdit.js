import { useModulesStore } from '@/stores/modules';

/**
 * Buka form penyedia (`vendor-profile-edit`) — staf dan portal memakai modul yang sama.
 * Action `staff_*` (tim pengadaan) menyimpan langsung; action `vendor_*` lewat alur tinjauan.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 */
export function useVendorEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Ubah penyedia yang sudah ada (tab baru per penyedia). */
    function openVendorEdit(row, opts = {}) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        if (!vendorId) return;
        const nama = String(row?.vendor_nama ?? '').trim() || 'Ubah penyedia';
        modulesStore.openModule(
            { module_id: 'vendor-profile-edit', name: nama, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                vendor_id: vendorId,
                title: 'Ubah Penyedia',
                ...(opts.tab ? { initial_tab: String(opts.tab) } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Tambah penyedia baru. */
    function openVendorCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Tambah Penyedia';
        modulesStore.openModule(
            { module_id: 'vendor-profile-edit', name: title, icon: 'pi pi-plus' },
            false,
            { mode: 'create', title, ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}) },
            true,
        );
    }

    return { openVendorCreate, openVendorEdit };
}
