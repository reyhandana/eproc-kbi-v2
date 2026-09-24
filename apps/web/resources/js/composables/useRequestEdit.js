import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form request (`request-edit`) sebagai panel/tab — buat atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openRequestEdit: (row: { request_id?: unknown, request_judul?: unknown }) => void,
 *   openRequestCreate: (opts?: { title?: string }) => void,
 * }}
 */
export function useRequestEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ request_id?: unknown, request_judul?: unknown }} row
     */
    function openRequestEdit(row) {
        const requestId = String(row?.request_id ?? '').trim();
        if (!requestId) return;
        const judul = String(row?.request_judul ?? '').trim() || 'Ubah request';
        modulesStore.openModule(
            {
                module_id: 'request-edit',
                name: judul,
                icon: 'pi pi-pencil',
            },
            false,
            {
                mode: 'edit',
                request_id: requestId,
                request_judul: judul,
                title: 'Ubah request',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /**
     * Buat request baru (tanpa request_id).
     * @param {{ title?: string }} [opts]
     */
    function openRequestCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Buat request';
        modulesStore.openModule(
            {
                module_id: 'request-edit',
                name: title,
                icon: 'pi pi-plus',
            },
            false,
            {
                mode: 'create',
                title,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openRequestEdit, openRequestCreate };
}
