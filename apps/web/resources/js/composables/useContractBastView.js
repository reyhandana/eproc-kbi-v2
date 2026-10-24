import { useModulesStore } from '@/stores/modules';

/**
 * Buka profil BAST (`contract-bast-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openContractBastView: (row: { bast_id?: unknown, bast_nomor?: unknown, contract_nomor?: unknown }) => void }}
 */
export function useContractBastView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka profil — dikirim di payload. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ bast_id?: unknown, bast_nomor?: unknown, contract_nomor?: unknown }} row
     */
    function openContractBastView(row) {
        const bastId = String(row?.bast_id ?? '').trim();
        if (!bastId) return;
        const judul = String(row?.bast_nomor ?? row?.contract_nomor ?? '').trim() || 'Detail BAST';
        modulesStore.openModule(
            {
                module_id: 'contract-bast-view',
                name: judul,
                icon: 'pi pi-eye',
            },
            false,
            {
                bast_id: bastId,
                bast_nomor: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openContractBastView };
}
