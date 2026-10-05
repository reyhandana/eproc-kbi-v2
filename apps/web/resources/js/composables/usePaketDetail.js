import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul Detail Paket Pengadaan (`paket-detail`) sebagai panel/tab per paket.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{ openPaketDetail: (row: { paket_id?: unknown, paket_judul?: unknown }, opts?: { tahap?: string }) => void }}
 */
export function usePaketDetail(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka detail. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Buka detail proses satu paket (tab baru per paket); `tahap` = kode tahap yang dipilih awal. */
    function openPaketDetail(row, opts = {}) {
        const paketId = String(row?.paket_id ?? '').trim();
        if (!paketId) return;
        const nama = String(row?.paket_judul ?? '').trim() || 'Detail Paket';
        modulesStore.openModule(
            { module_id: 'paket-detail', name: nama, icon: 'pi pi-sitemap' },
            false,
            {
                paket_id: paketId,
                title: 'Detail Paket Pengadaan',
                ...(opts.tahap ? { initial_tahap: String(opts.tahap) } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openPaketDetail };
}
