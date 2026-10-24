import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul profil kontrak (`contract-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openContractView: (row: { contract_id?: unknown, contract_title?: unknown, contract_nomor?: unknown }) => void }}
 */
export function useContractView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka profil — dikirim di payload. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ contract_id?: unknown, contract_title?: unknown, contract_nomor?: unknown, title?: unknown }} row
     */
    function openContractView(row) {
        const contractId = String(row?.contract_id ?? '').trim();
        if (!contractId) return;
        const judul = String(row?.contract_title ?? row?.title ?? row?.contract_nomor ?? '').trim() || 'Detail kontrak';
        modulesStore.openModule(
            {
                module_id: 'contract-view',
                name: judul,
                icon: 'pi pi-eye',
            },
            false,
            {
                contract_id: contractId,
                contract_title: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openContractView };
}
