import { useModulesStore } from '@/stores/modules';

/**
 * Buka halaman baca berita (`berita-view`) sebagai tab.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 */
export function useBeritaView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka halaman baca. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ berita_id?: unknown, berita_judul?: unknown }} row
     */
    function openBeritaView(row) {
        const beritaId = String(row?.berita_id ?? '').trim();
        if (!beritaId) return;
        const judul = String(row?.berita_judul ?? '').trim() || 'Baca berita';
        modulesStore.openModule(
            { module_id: 'berita-view', name: judul, icon: 'ti ti-eye' },
            false,
            {
                berita_id: beritaId,
                berita_judul: judul,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openBeritaView };
}
