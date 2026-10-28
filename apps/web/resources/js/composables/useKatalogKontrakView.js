import { useModulesStore } from '@/stores/modules';

/**
 * Buka detail kontrak katalog.
 * @param {string} [fromModuleId]
 */
export function useKatalogKontrakView(fromModuleId) {
    const modulesStore = useModulesStore();
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** @param {{ katalog_kontrak_id?: unknown, katalog_kontrak_kode?: unknown, katalog_kontrak_judul?: unknown }} row */
    function openKatalogKontrakView(row) {
        const id = String(row?.katalog_kontrak_id ?? '').trim();
        if (!id) return;
        const kode = String(row?.katalog_kontrak_kode ?? '').trim();
        const judul = String(row?.katalog_kontrak_judul ?? '').trim() || 'Detail kontrak';
        modulesStore.openModule(
            { module_id: 'katalog-kontrak-view', name: kode || judul, icon: 'pi pi-eye' },
            false,
            {
                katalog_kontrak_id: id,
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

    return { openKatalogKontrakView };
}
