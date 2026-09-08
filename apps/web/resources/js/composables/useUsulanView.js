import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul profil usulan (`usulan-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openUsulanView: (row: { usulan_id?: unknown, usulan_judul?: unknown }) => void }}
 */
export function useUsulanView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka profil — dikirim di payload. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ usulan_id?: unknown, usulan_judul?: unknown }} row
     */
    function openUsulanView(row) {
        const usulanId = String(row?.usulan_id ?? '').trim();
        if (!usulanId) return;
        const judul = String(row?.usulan_judul ?? '').trim() || 'Detail usulan';
        modulesStore.openModule(
            {
                module_id: 'usulan-view',
                name: judul,
                icon: 'pi pi-eye',
            },
            false,
            {
                usulan_id: usulanId,
                usulan_judul: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openUsulanView };
}
