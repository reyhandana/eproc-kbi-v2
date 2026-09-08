import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form usulan (`usulan-edit`) sebagai dialog/modal — buat atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openUsulanEdit: (row: { usulan_id?: unknown, usulan_judul?: unknown }) => void,
 *   openUsulanCreate: (opts?: { title?: string }) => void,
 * }}
 */
export function useUsulanEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ usulan_id?: unknown, usulan_judul?: unknown }} row
     */
    function openUsulanEdit(row) {
        const usulanId = String(row?.usulan_id ?? '').trim();
        if (!usulanId) return;
        const judul = String(row?.usulan_judul ?? '').trim() || 'Ubah usulan';
        modulesStore.openModule(
            {
                module_id: 'usulan-edit',
                name: 'Ubah usulan',
                icon: 'pi pi-pencil',
            },
            true,
            {
                mode: 'edit',
                usulan_id: usulanId,
                usulan_judul: judul,
                title: 'Ubah usulan',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
            { size: 'module', maximizable: true },
        );
    }

    /**
     * Buat usulan baru (tanpa usulan_id).
     * @param {{ title?: string }} [opts]
     */
    function openUsulanCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Buat usulan';
        modulesStore.openModule(
            {
                module_id: 'usulan-edit',
                name: title,
                icon: 'pi pi-plus',
            },
            true,
            {
                mode: 'create',
                title,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            false,
            { size: 'module', maximizable: true },
        );
    }

    return { openUsulanEdit, openUsulanCreate };
}
