import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form paket RUP (`plan-edit`) sebagai panel/tab — tambah atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openPlanEdit: (row: { plan_item_id?: unknown, plan_item_nama?: unknown }) => void,
 *   openPlanCreate: (opts?: { title?: string }) => void,
 * }}
 */
export function usePlanEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Ubah paket yang sudah ada (tab baru per paket). */
    function openPlanEdit(row) {
        const itemId = String(row?.plan_item_id ?? '').trim();
        if (!itemId) return;
        const nama = String(row?.plan_item_nama ?? '').trim() || 'Ubah paket RUP';
        modulesStore.openModule(
            { module_id: 'plan-edit', name: nama, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                plan_item_id: itemId,
                title: 'Ubah Paket RUP',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Tambah paket RUP baru. */
    function openPlanCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Tambah Paket RUP';
        modulesStore.openModule(
            { module_id: 'plan-edit', name: title, icon: 'pi pi-plus' },
            false,
            { mode: 'create', title, ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}) },
            true,
        );
    }

    return { openPlanEdit, openPlanCreate };
}
