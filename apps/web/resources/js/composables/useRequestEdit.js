import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form request (`request-edit`) sebagai panel/tab — buat atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openRequestEdit: (row: { request_id?: unknown, request_judul?: unknown }) => void,
 *   openRequestCreate: (opts?: { title?: string, plan_item_id?: string }) => void,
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
     * Buat request baru (tanpa request_id). `plan_item_id` (opsional) = paket RUP yang langsung dipilih.
     * @param {{ title?: string, plan_item_id?: string }} [opts]
     */
    function openRequestCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Buat request';
        const planItemId = String(opts.plan_item_id ?? '').trim();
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
                ...(planItemId ? { plan_item_id: planItemId } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openRequestEdit, openRequestCreate };
}
