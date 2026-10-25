import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail tiket (`helpdesk-view`) sebagai tab.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 */
export function useHelpdeskView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka halaman detail. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ helpdesk_tiket_id?: unknown, helpdesk_tiket_judul?: unknown }} row
     */
    function openHelpdeskView(row) {
        const tiketId = String(row?.helpdesk_tiket_id ?? '').trim();
        if (!tiketId) return;
        const judul = String(row?.helpdesk_tiket_judul ?? '').trim() || 'Detail tiket';
        modulesStore.openModule(
            { module_id: 'helpdesk-view', name: judul, icon: 'ti ti-eye' },
            false,
            {
                helpdesk_tiket_id: tiketId,
                helpdesk_tiket_judul: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openHelpdeskView };
}
