import { useModulesStore } from '@/stores/modules';

/** Cadangan payload detail bila prop tab belum siap di onMounted. */
export const REQUEST_VIEW_PAYLOAD_KEY = 'fw:request-view:payload';

/**
 * Payload buka detail terakhir — dibaca sync di boot view.
 * @type {Record<string, unknown>|null}
 */
let pendingRequestView = null;

/** Baca payload tertunda tanpa menghapus (aman Strict Mode). */
export function peekPendingRequestView() {
    return pendingRequestView;
}

/** Hapus cadangan setelah detail berhasil memuat. */
export function clearPendingRequestView() {
    pendingRequestView = null;
    try {
        sessionStorage.removeItem(REQUEST_VIEW_PAYLOAD_KEY);
    } catch {
        /* ignore */
    }
}

/**
 * Baca cadangan session (≤2 menit) tanpa menghapus.
 * @returns {Record<string, unknown>|null}
 */
export function peekSessionRequestView() {
    try {
        const raw = sessionStorage.getItem(REQUEST_VIEW_PAYLOAD_KEY);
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
 * Ambil request_id dari argumen bebas (objek baris, string, atau event-like).
 * @param {unknown} row
 * @returns {string}
 */
export function extractRequestId(row) {
    if (row == null) return '';
    if (typeof row === 'string' || typeof row === 'number') return String(row).trim();
    if (typeof row !== 'object') return '';
    const o = /** @type {Record<string, unknown>} */ (row);
    return String(
        o.request_id ?? o.approval_instance_dokumen_id ?? o.entity_id ?? o.id ?? '',
    ).trim();
}

/**
 * Buka modul profil request (`request-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber untuk konteks kembali.
 * @returns {{ openRequestView: (row: unknown) => void }}
 */
export function useRequestView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka profil — dikirim di payload. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row Baris daftar / objek `{ request_id }` / string UUID.
     */
    function openRequestView(row) {
        const requestId = extractRequestId(row);
        if (!requestId) return;
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const judul = String(o.request_judul ?? '').trim() || 'Detail request';
        const tugasId = String(o.approval_tugas_id ?? '').trim();
        const initialTab = String(o.initial_tab ?? '').trim();
        const payload = {
            request_id: requestId,
            request_judul: judul,
            ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            ...(tugasId ? { approval_tugas_id: tugasId } : {}),
            ...(initialTab ? { initial_tab: initialTab } : {}),
            t: Date.now(),
        };

        // Cadangan sync: prop tab kadang kosong di tick pertama mount.
        pendingRequestView = payload;
        try {
            sessionStorage.setItem(REQUEST_VIEW_PAYLOAD_KEY, JSON.stringify(payload));
        } catch {
            /* ignore quota / private mode */
        }

        void modulesStore.openModule(
            {
                module_id: 'request-view',
                name: judul,
                icon: 'pi pi-eye',
            },
            false,
            payload,
            true,
        );
    }

    return { openRequestView };
}
