import { useModulesStore } from '@/stores/modules';

/**
 * Buka preview satu berkas kualifikasi (`vendor-kualifikasi-view`).
 * @param {string} [fromModuleId]
 */
export function useVendorKualifikasiView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ vendor_dokumen_id?: unknown, vendor_dokumen_nama?: unknown, vendor_dokumen_url?: unknown }} row
     */
    function openVendorKualifikasiView(row) {
        const id = String(row?.vendor_dokumen_id ?? '').trim();
        if (!id) return;
        const nama = String(row?.vendor_dokumen_nama ?? '').trim() || 'Dokumen';
        void modulesStore.openModule(
            { module_id: 'vendor-kualifikasi-view', name: nama, icon: 'pi pi-eye' },
            false,
            {
                vendor_dokumen_id: id,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openVendorKualifikasiView };
}
