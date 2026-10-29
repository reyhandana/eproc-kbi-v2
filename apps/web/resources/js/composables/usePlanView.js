import { useModulesStore } from '@/stores/modules';

/** Cadangan payload detail bila prop tab belum siap di onMounted. */
export const PLAN_VIEW_PAYLOAD_KEY = 'fw:plan-view:payload';

/** Payload buka detail terakhir — dibaca sync di boot view. */
let pendingPlanView = null;

/** Baca payload tertunda tanpa menghapus (aman Strict Mode). */
export function peekPendingPlanView() {
    return pendingPlanView;
}

/** Hapus cadangan setelah detail berhasil memuat. */
export function clearPendingPlanView() {
    pendingPlanView = null;
    try {
        sessionStorage.removeItem(PLAN_VIEW_PAYLOAD_KEY);
    } catch {
        /* ignore */
    }
}

/** Baca cadangan session (≤2 menit) tanpa menghapus. */
export function peekSessionPlanView() {
    try {
        const raw = sessionStorage.getItem(PLAN_VIEW_PAYLOAD_KEY);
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
 * Ambil plan_item_id dari argumen bebas.
 * @param {unknown} row
 * @returns {string}
 */
export function extractPlanItemId(row) {
    if (row == null) return '';
    if (typeof row === 'string' || typeof row === 'number') return String(row).trim();
    if (typeof row !== 'object') return '';
    const o = /** @type {Record<string, unknown>} */ (row);
    return String(o.plan_item_id ?? o.id ?? '').trim();
}

/**
 * Buka modul profil paket RUP (`plan-view`) sebagai tab multi-instance.
 *
 * @param {string} [fromModuleId] Modul sumber (`plan`, `plan-monitoring`, …).
 * @returns {{ openPlanView: (row: unknown) => void }}
 */
export function usePlanView(fromModuleId) {
    const modulesStore = useModulesStore();
    /** Modul yang membuka profil — dikirim di payload. */
    const sourceModuleId = String(fromModuleId ?? '').trim();

    /**
     * @param {unknown} row Baris daftar / objek `{ plan_item_id }` / string UUID.
     */
    function openPlanView(row) {
        const planItemId = extractPlanItemId(row);
        if (!planItemId) return;
        const o = row && typeof row === 'object' ? /** @type {Record<string, unknown>} */ (row) : {};
        const nama = String(o.plan_item_nama ?? '').trim() || 'Detail paket RUP';
        const payload = {
            plan_item_id: planItemId,
            plan_item_nama: nama,
            ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
            t: Date.now(),
        };

        pendingPlanView = payload;
        try {
            sessionStorage.setItem(PLAN_VIEW_PAYLOAD_KEY, JSON.stringify(payload));
        } catch {
            /* ignore */
        }

        void modulesStore.openModule(
            {
                module_id: 'plan-view',
                name: nama,
                icon: 'pi pi-eye',
            },
            false,
            payload,
            true,
        );
    }

    return { openPlanView };
}
