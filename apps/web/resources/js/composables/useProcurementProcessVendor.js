import { useModulesStore } from '@/stores/modules';

/**
 * Buka kertas kerja pengadaan sisi penyedia (`procurement-process-vendor`) untuk satu paket.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openProcurementProcessVendor: (row: unknown) => void }}
 */
export function useProcurementProcessVendor(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka kertas kerja. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row Baris paket (`paket_id`) atau string UUID. Opsional `select_tahap_id` / `paket_tahap_id`.
     */
    function openProcurementProcessVendor(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(
            typeof row === 'string' ? row : (o.paket_id ?? o.proc_req_id ?? o.id ?? ''),
        ).trim();
        if (!id) return;
        const judul = String(o.paket_judul ?? o.proc_req_judul ?? '').trim() || 'Proses Pengadaan';
        const nomor = String(o.paket_kode ?? o.proc_req_nomor ?? '').trim();
        /** Tahap yang ingin dibuka langsung di kertas kerja (opsional). */
        const tahapId = String(o.select_tahap_id ?? o.paket_tahap_id ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'procurement-process-vendor',
                name: nomor ? `Proses · ${nomor}` : 'Proses Pengadaan',
                icon: 'pi pi-sitemap',
            },
            false,
            {
                paket_id: id,
                paket_judul: judul,
                paket_kode: nomor || null,
                ...(tahapId ? { select_tahap_id: tahapId } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openProcurementProcessVendor };
}
