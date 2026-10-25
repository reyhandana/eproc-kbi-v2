import { useModulesStore } from '@/stores/modules';

/**
 * Buka form dokumen kualifikasi (`vendor-kualifikasi-edit`).
 * @param {string} [fromModuleId]
 */
export function useVendorKualifikasiEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ vendor_id?: unknown, vendor_nama?: unknown }} row
     * @param {{ tab?: string }} [opts]
     */
    function openVendorKualifikasiEdit(row, opts = {}) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        if (!vendorId) return;
        const nama = String(row?.vendor_nama ?? '').trim() || 'Kualifikasi';
        void modulesStore.openModule(
            { module_id: 'vendor-kualifikasi-edit', name: nama, icon: 'pi pi-file' },
            false,
            {
                mode: 'edit',
                vendor_id: vendorId,
                title: 'Lengkapi Kualifikasi',
                ...(opts.tab ? { initial_tab: String(opts.tab) } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openVendorKualifikasiEdit };
}
