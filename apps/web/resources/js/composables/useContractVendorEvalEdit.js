import { useModulesStore } from '@/stores/modules';

/**
 * Buka form skor berbobot (`contract-vendor-eval-edit`) sebagai tab.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{ openContractVendorEvalEdit: (row: object) => void }}
 */
export function useContractVendorEvalEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ mode?: unknown, contract_id?: unknown, contract_title?: unknown, vendor_performance_review_id?: unknown, title?: unknown }} row
     */
    function openContractVendorEvalEdit(row) {
        const contractId = String(row?.contract_id ?? '').trim();
        if (!contractId) return;
        const reviewId = String(row?.vendor_performance_review_id ?? '').trim();
        const mode = String(row?.mode ?? (reviewId ? 'edit' : 'create')).trim() || 'create';
        const judul = String(row?.title ?? row?.contract_title ?? '').trim()
            || (mode === 'create' ? 'Buat penilaian' : 'Ubah penilaian');
        modulesStore.openModule(
            {
                module_id: 'contract-vendor-eval-edit',
                name: judul,
                icon: 'pi pi-star',
            },
            false,
            {
                mode,
                contract_id: contractId,
                contract_title: String(row?.contract_title ?? '').trim(),
                vendor_performance_review_id: reviewId || undefined,
                title: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openContractVendorEvalEdit };
}
