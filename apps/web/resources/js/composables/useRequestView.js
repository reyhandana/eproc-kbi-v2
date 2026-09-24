import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul profil request (`request-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openRequestView: (row: { request_id?: unknown, request_judul?: unknown }) => void }}
 */
export function useRequestView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka profil — dikirim di payload. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ request_id?: unknown, request_judul?: unknown }} row
     */
    function openRequestView(row) {
        const requestId = String(row?.request_id ?? '').trim();
        if (!requestId) return;
        const judul = String(row?.request_judul ?? '').trim() || 'Detail request';
        modulesStore.openModule(
            {
                module_id: 'request-view',
                name: judul,
                icon: 'pi pi-eye',
            },
            false,
            {
                request_id: requestId,
                request_judul: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openRequestView };
}
