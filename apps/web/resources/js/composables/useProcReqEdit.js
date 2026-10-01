import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form Procurement Request (`procurement-request-edit`) sebagai panel/tab.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openProcReqEdit: (row: { proc_req_id?: unknown, proc_req_judul?: unknown }) => void,
 *   openProcReqCreate: (opts?: { pola?: string, title?: string }) => void,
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
        const judul = String(row?.proc_req_judul ?? '').trim() || 'Ubah Procurement Request';
        modulesStore.openModule(
            { module_id: 'procurement-request-edit', name: judul, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                proc_req_id: id,
                title: 'Ubah Procurement Request',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Buat ProcReq baru dengan pola terpilih (rup_langsung | konsolidasi | pemecahan). */
    function openProcReqCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Buat Procurement Request';
        modulesStore.openModule(
            { module_id: 'procurement-request-edit', name: title, icon: 'pi pi-plus' },
            false,
            {
                mode: 'create',
                title,
                pola: String(opts.pola ?? 'rup_langsung'),
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    return { openProcReqCreate, openProcReqEdit };
}
