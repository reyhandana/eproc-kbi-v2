import { useModulesStore } from '@/stores/modules';

/**
 * Buka panel tinjauan kelengkapan penyedia.
 *
 * @param {string} [fromModuleId]
 */
export function useVendorComplianceEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul pemanggil. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ vendor_id?: unknown, vendor_nama?: unknown }} row
     */
    function openVendorComplianceEdit(row) {
        const vendorId = String(row?.vendor_id ?? '').trim();
        if (!vendorId) return;
        const judul = String(row?.vendor_nama ?? '').trim() || 'Tinjauan kelengkapan';
        modulesStore.openModule(
            { module_id: 'vendor-compliance-edit', name: judul, icon: 'pi pi-shield' },
            false,
            {
                vendor_id: vendorId,
                title: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openVendorComplianceEdit };
}
