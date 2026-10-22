import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form Procurement Request (`procurement-request-edit`) sebagai panel/tab.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openProcReqEdit: (row: { proc_req_id?: unknown, proc_req_judul?: unknown }) => void,
 *   openProcReqCreate: (opts?: { pola?: string, title?: string, request_ids?: string[] }) => void,
 * }}
 */
export function useProcReqEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Ubah ProcReq yang sudah ada (tab baru per dokumen). */
    function openProcReqEdit(row) {
        const id = String(row?.proc_req_id ?? '').trim();
        if (!id) return;
        const judul = String(row?.proc_req_judul ?? '').trim() || 'Ubah Paket Pengadaan';
        modulesStore.openModule(
            { module_id: 'procurement-request-edit', name: judul, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                proc_req_id: id,
                title: 'Ubah Paket Pengadaan',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /**
     * Buat paket baru (wizard 3 langkah). Opsional `request_ids` dari PR Masuk untuk pra-muat item.
     * Pola diset otomatis di form menurut jumlah PR sumber.
     */
    function openProcReqCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Buat Paket Pengadaan';
        const requestIds = Array.isArray(opts.request_ids)
            ? opts.request_ids.map((id) => String(id ?? '').trim()).filter(Boolean)
            : [];
        modulesStore.openModule(
            { module_id: 'procurement-request-edit', name: title, icon: 'pi pi-plus' },
            false,
            {
                mode: 'create',
                title,
                pola: String(opts.pola ?? 'pr_langsung'),
                ...(requestIds.length ? { request_ids: requestIds } : {}),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openProcReqCreate, openProcReqEdit };
}
