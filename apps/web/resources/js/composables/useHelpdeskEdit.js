import { useModulesStore } from '@/stores/modules';

/**
 * Buka form tiket (`helpdesk-edit`) sebagai tab.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 */
export function useHelpdeskEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ helpdesk_tiket_id?: unknown, helpdesk_tiket_judul?: unknown }} [row]
     */
    function openHelpdeskEdit(row) {
        const tiketId = String(row?.helpdesk_tiket_id ?? '').trim();
        const judul = String(row?.helpdesk_tiket_judul ?? '').trim() || (tiketId ? 'Ubah tiket' : 'Ajukan tiket');
        modulesStore.openModule(
            { module_id: 'helpdesk-edit', name: judul, icon: 'ti ti-pencil' },
            false,
            {
                mode: tiketId ? 'edit' : 'create',
                ...(tiketId ? { helpdesk_tiket_id: tiketId, helpdesk_tiket_judul: judul } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openHelpdeskCreate: () => openHelpdeskEdit(), openHelpdeskEdit };
}
