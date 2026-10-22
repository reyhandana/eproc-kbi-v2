import { useModulesStore } from '@/stores/modules';
import { useToast } from '@/composables/useToast';

/**
 * Entry form data paket untuk katalog `paket*` — dialihkan ke modul Paket Pengadaan.
 * Pembentukan/ubah data hanya di `procurement-request` → `procurement-paket-edit`.
 *
 * @param {string} [fromModuleId]
 */
export function usePaketEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    const toast = useToast();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Buka daftar Paket Pengadaan (bukan form paket-edit). */
    function goProcurementRequest() {
        toast.info('Bentuk atau ubah data pengadaan lewat menu Paket Pengadaan.');
        modulesStore.openModule(
            { module_id: 'procurement-request', name: 'Paket Pengadaan', icon: 'pi pi-box' },
            false,
            sourceModuleId ? { from_module_id: sourceModuleId } : {},
            false,
        );
    }

    /** @deprecated Dialihkan ke procurement-request. */
    function openPaketEdit(_row) {
        goProcurementRequest();
    }

    /** @deprecated Dialihkan ke procurement-request. */
    function openPaketCreate(_opts = {}) {
        goProcurementRequest();
    }

    return { openPaketEdit, openPaketCreate };
}
