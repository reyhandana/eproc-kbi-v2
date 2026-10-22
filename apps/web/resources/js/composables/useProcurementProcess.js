import { useModulesStore } from '@/stores/modules';

/**
 * Buka kertas kerja pengadaan (`procurement-process`) untuk satu paket sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openProcurementProcess: (row: unknown) => void }}
 */
export function useProcurementProcess(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka kertas kerja. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row Baris paket (`proc_req_id` / `paket_id`) atau string UUID. Bila baris membawa
     *   `paket_tahap_id` (daftar modul tahap), kertas kerja langsung membuka tab tahap itu.
     */
    function openProcurementProcess(row) {
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const id = String(
            typeof row === 'string' ? row : (o.paket_id ?? o.proc_req_id ?? o.id ?? ''),
        ).trim();
        if (!id) return;
        const judul = String(o.proc_req_judul ?? o.paket_judul ?? '').trim() || 'Kertas Kerja Pengadaan';
        const nomor = String(o.proc_req_nomor ?? o.paket_kode ?? '').trim();
        /** Tahap yang ingin dibuka langsung di kertas kerja (opsional). */
        const tahapId = String(o.select_tahap_id ?? o.paket_tahap_id ?? '').trim();

        void modulesStore.openModule(
            {
                module_id: 'procurement-process',
                name: nomor ? `Proses ${nomor}` : 'Proses Pengadaan',
                icon: 'pi pi-play-circle',
            },
            false,
            {
                paket_id: id,
                /** Alias lama dari API view (proc_req_*) — dibaca juga oleh resolvePayload. */
                proc_req_id: id,
                paket_judul: judul,
                paket_kode: nomor || null,
                ...(tahapId ? { select_tahap_id: tahapId } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openProcurementProcess };
}
