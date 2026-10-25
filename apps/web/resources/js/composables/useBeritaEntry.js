import { useModulesStore } from '@/stores/modules';

/**
 * Buka form berita (`berita-entry`) sebagai tab — buat atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber, dikirim di payload.
 */
export function useBeritaEntry(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {{ berita_id?: unknown, berita_judul?: unknown }} row
     */
    function openBeritaEdit(row) {
        const beritaId = String(row?.berita_id ?? '').trim();
        if (!beritaId) return;
        const judul = String(row?.berita_judul ?? '').trim() || 'Ubah berita';
        modulesStore.openModule(
            { module_id: 'berita-entry', name: judul, icon: 'ti ti-pencil' },
            false,
            {
                mode: 'edit',
                berita_id: beritaId,
                berita_judul: judul,
                title: 'Ubah berita',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Buka form kosong. */
    function openBeritaCreate() {
        modulesStore.openModule(
            { module_id: 'berita-entry', name: 'Tulis berita', icon: 'ti ti-pencil' },
            false,
            {
                mode: 'create',
                title: 'Tulis berita',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openBeritaEdit, openBeritaCreate };
}
