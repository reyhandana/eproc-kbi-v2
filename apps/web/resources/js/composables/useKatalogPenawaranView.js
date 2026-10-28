import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail RFQ e-katalog (pembeli).
 * @param {string} [fromModuleId]
 */
export function useKatalogPenawaranView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {{ katalog_penawaran_id?: unknown, katalog_penawaran_kode?: unknown, katalog_penawaran_judul?: unknown }} row */
    function openKatalogPenawaranView(row) {
        const id = String(row?.katalog_penawaran_id ?? '').trim();
        if (!id) return;
        const kode = String(row?.katalog_penawaran_kode ?? '').trim();
        const judul = String(row?.katalog_penawaran_judul ?? '').trim() || 'Detail penawaran';
        const name = kode ? `${kode}` : judul;
        modulesStore.openModule(
            { module_id: 'katalog-penawaran-view', name, icon: 'pi pi-eye' },
            false,
            {
                katalog_penawaran_id: id,
                title: judul,
                ...(String(row?.user_jabatan_id ?? '').trim()
                    ? { user_jabatan_id: String(row.user_jabatan_id).trim() }
                    : {}),
                ...(String(row?.instansi_id ?? '').trim()
                    ? { instansi_id: String(row.instansi_id).trim() }
                    : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openKatalogPenawaranView };
}
