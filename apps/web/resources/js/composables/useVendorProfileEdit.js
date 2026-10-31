import { useModulesStore } from '@/stores/modules';

/**
 * Buka form data perusahaan penyedia (`vendor-profile-edit`).
 * @param {string} [fromModuleId]
 */
export function useVendorProfileEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ vendor_id?: unknown, vendor_nama?: unknown }} row
     * @param {{ tab?: string }} [opts]
     */
    function openVendorProfileEdit(row, opts = {}) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        if (!vendorId) return;
        const nama = String(row?.vendor_nama ?? '').trim() || 'Profil Penyedia';
        void modulesStore.openModule(
            { module_id: 'vendor-profile-edit', name: nama, icon: 'pi pi-user-edit' },
            false,
            {
                mode: 'edit',
                vendor_id: vendorId,
                title: 'Ubah Profil',
                ...(opts.tab ? { initial_tab: String(opts.tab) } : {}),
                /** Paksa pindah tab meski form penyedia yang sama sudah terbuka. */
                nav_at: Date.now(),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
        );
    }

    return { openVendorProfileEdit };
}
