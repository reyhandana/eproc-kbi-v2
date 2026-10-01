import { useModulesStore } from '@/stores/modules';

/**
 * Buka modul form paket pengadaan (`paket-edit`) sebagai panel/tab — bentuk dari Procurement Request atau ubah.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openPaketEdit: (row: { paket_id?: unknown, paket_judul?: unknown }) => void,
 *   openPaketCreate: (opts?: { proc_req_ids?: string[], title?: string }) => void,
 * }}
 */
export function usePaketEdit(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka form. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /** Ubah paket draft (tab baru per paket). */
    function openPaketEdit(row) {
        const paketId = String(row?.paket_id ?? '').trim();
        if (!paketId) return;
        const nama = String(row?.paket_judul ?? '').trim() || 'Ubah Paket Pengadaan';
        modulesStore.openModule(
            { module_id: 'paket-edit', name: nama, icon: 'pi pi-pencil' },
            false,
            {
                mode: 'edit',
                paket_id: paketId,
                title: 'Ubah Paket Pengadaan',
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            },
            true,
        );
    }

    /** Bentuk paket baru dari Procurement Request terpilih. */
    function openPaketCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Bentuk Paket Pengadaan';
        const procReqIds = Array.isArray(opts.proc_req_ids) ? opts.proc_req_ids.filter(Boolean) : [];
        modulesStore.openModule(
            { module_id: 'paket-edit', name: title, icon: 'pi pi-plus' },
            false,
            { mode: 'create', title, proc_req_ids: procReqIds, ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}) },
            true,
        );
    }

    return { openPaketEdit, openPaketCreate };
}
