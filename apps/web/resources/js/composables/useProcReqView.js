import { useModulesStore } from '@/stores/modules';

/** Cadangan payload detail bila prop tab belum siap di onMounted. */
export const PROC_REQ_VIEW_PAYLOAD_KEY = 'fw:procurement-paket-view:payload';

/**
 * Payload buka detail terakhir — dibaca sync di boot view.
 * @type {Record<string, unknown>|null}
 */
let pendingProcReqView = null;

/** Baca payload tertunda tanpa menghapus (aman Strict Mode). */
export function peekPendingProcReqView() {
    return pendingProcReqView;
}

/** Hapus cadangan setelah detail berhasil memuat. */
export function clearPendingProcReqView() {
    pendingProcReqView = null;
    try {
        sessionStorage.removeItem(PROC_REQ_VIEW_PAYLOAD_KEY);
    } catch {
        /* ignore */
    }
}

/**
 * Baca cadangan session (≤2 menit) tanpa menghapus.
 * @returns {Record<string, unknown>|null}
 */
export function peekSessionProcReqView() {
    try {
        const raw = sessionStorage.getItem(PROC_REQ_VIEW_PAYLOAD_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;
        const age = Date.now() - Number(parsed.t ?? 0);
        if (!Number.isFinite(age) || age < 0 || age > 120000) return null;
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Ambil proc_req_id dari argumen bebas (objek baris, string, atau event-like).
 * @param {unknown} row
 * @returns {string}
 */
export function extractProcReqId(row) {
    if (row == null) return '';
    if (typeof row === 'string' || typeof row === 'number') return String(row).trim();
    if (typeof row !== 'object') return '';
    const o = /** @type {Record<string, unknown>} */ (row);
    return String(o.proc_req_id ?? o.id ?? '').trim();
}

/**
 * Buka modul detail paket pengadaan (`procurement-paket-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openProcReqView: (row: unknown) => void }}
 */
export function useProcReqView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka detail. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row Baris daftar, objek `{ proc_req_id }`, atau string UUID.
     */
    function openProcReqView(row) {
        const id = extractProcReqId(row);
        if (!id) return;
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const judul = String(o.proc_req_judul ?? '').trim() || 'Detail Paket Pengadaan';
        const nomor = String(o.proc_req_nomor ?? '').trim();
        const tugasId = String(o.approval_tugas_id ?? '').trim();
        const initialTab = String(o.initial_tab ?? '').trim();
        const tabName = nomor || judul;
        const payload = {
            proc_req_id: id,
            proc_req_judul: judul,
            proc_req_nomor: nomor || null,
            ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            ...(tugasId ? { approval_tugas_id: tugasId } : {}),
            ...(initialTab ? { initial_tab: initialTab } : {}),
            t: Date.now(),
        };

        // Cadangan sync: prop tab kadang kosong di tick pertama mount.
        pendingProcReqView = payload;
        try {
            sessionStorage.setItem(PROC_REQ_VIEW_PAYLOAD_KEY, JSON.stringify(payload));
        } catch {
            /* ignore quota / private mode */
        }

        void modulesStore.openModule(
            {
                module_id: 'procurement-paket-view',
                name: tabName,
                icon: 'pi pi-eye',
            },
            false,
            {
                proc_req_id: id,
                proc_req_judul: judul,
                proc_req_nomor: nomor || null,
                ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
                ...(tugasId ? { approval_tugas_id: tugasId } : {}),
                ...(initialTab ? { initial_tab: initialTab } : {}),
            },
            true,
        );
    }

    return { openProcReqView };
}
