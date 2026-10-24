import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form setup kontrak (`contract-edit`) sebagai panel/tab.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{ openContractEdit: (row: { contract_id?: unknown, contract_title?: unknown, contract_nomor?: unknown }) => void }}
 */
export function useContractEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ contract_id?: unknown, contract_title?: unknown, contract_nomor?: unknown, title?: unknown }} row
     */
    function openContractEdit(row) {
        const contractId = String(row?.contract_id ?? '').trim();
        if (!contractId) return;
        const judul = String(row?.contract_title ?? row?.title ?? row?.contract_nomor ?? '').trim() || 'Ubah kontrak';
        modulesStore.openModule(
            {
                module_id: 'contract-edit',
                name: judul,
                icon: 'pi pi-pencil',
            },
            false,
            {
                mode: 'edit',
                contract_id: contractId,
                contract_title: judul,
                title: 'Ubah kontrak',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openContractEdit };
}
