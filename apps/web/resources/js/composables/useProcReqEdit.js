import { useModulesStore } from '@/stores/modules';

/** Cadangan seed PR (session) bila prop payload tab belum siap. */
export const PROC_REQ_EDIT_SEED_KEY = 'fw:procurement-paket-edit:seed';

/**
 * Seed create terakhir — dibaca sync di boot form (lebih andal daripada prop tab saja).
 * @type {Record<string, unknown>|null}
 */
let pendingProcReqCreateSeed = null;

/**
 * Bentuk objek PR untuk opsi Select (bukan cuma id).
 * @param {Record<string, unknown>} row
 * @returns {Record<string, unknown>|null}
 */
function toRequestSeedRow(row) {
    const requestId = String(row?.request_id ?? row?.value ?? '').trim();
    if (!requestId) return null;
    const total = Number(row?.total_qty ?? row?.qty_total ?? 0);
    const alokasi = Number(row?.alokasi_qty ?? row?.qty_dialokasi ?? 0);
    const sisaRaw = Number(row?.sisa_qty ?? (total > 0 ? Math.max(0, total - alokasi) : 0));
    return {
        request_id: requestId,
        request_nomor: row?.request_nomor ?? null,
        request_judul: row?.request_judul ?? null,
        request_hps: row?.request_hps ?? null,
        request_pagu: row?.request_pagu ?? null,
        request_tanggal: row?.request_tanggal ?? null,
        unit_id: row?.unit_id ?? null,
        organisasi_id: row?.organisasi_id ?? null,
        unit_nama: row?.unit_nama ?? row?.unit_label ?? null,
        total_qty: total || null,
        alokasi_qty: alokasi || null,
        sisa_qty: sisaRaw > 0 ? sisaRaw : Math.max(1, total - alokasi || 1),
    };
}

/** Baca seed tertunda tanpa menghapus (aman untuk Strict Mode double-mount). */
export function peekPendingProcReqCreateSeed() {
    return pendingProcReqCreateSeed;
}

/** Hapus seed tertunda setelah berhasil diterapkan di form. */
export function clearPendingProcReqCreateSeed() {
    pendingProcReqCreateSeed = null;
    try {
        sessionStorage.removeItem(PROC_REQ_EDIT_SEED_KEY);
    } catch {
        /* ignore */
    }
}

/**
 * Baca cadangan session tanpa menghapus.
 * @returns {Record<string, unknown>|null}
 */
export function peekSessionProcReqCreateSeed() {
    try {
        const raw = sessionStorage.getItem(PROC_REQ_EDIT_SEED_KEY);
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
 * Buka modul form Procurement Request (`procurement-paket-edit`) sebagai panel/tab.
 *
 * @param {string} [fromModuleId] Modul sumber — dikirim di payload (konteks pemanggil).
 * @returns {{
 *   openProcReqEdit: (row: { proc_req_id?: unknown, proc_req_judul?: unknown }) => void,
 *   openProcReqCreate: (opts?: {
 *     pola?: string,
 *     title?: string,
 *     request_ids?: string[],
 *     request_seed?: Array<Record<string, unknown>>,
 *   }) => void,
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
            { module_id: 'procurement-paket-edit', name: judul, icon: 'pi pi-pencil' },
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
     * Buat paket baru. Bawa objek PR penuh di `request_seed` agar Select langsung menampilkan label.
     */
    function openProcReqCreate(opts = {}) {
        const title = String(opts.title ?? '').trim() || 'Buat Paket Pengadaan';
        const requestSeed = Array.isArray(opts.request_seed)
            ? opts.request_seed.map((row) => toRequestSeedRow(row)).filter(Boolean)
            : [];
        const requestIds = Array.isArray(opts.request_ids)
            ? opts.request_ids.map((id) => String(id ?? '').trim()).filter(Boolean)
            : [];
        const ids = [
            ...new Set(
                (requestIds.length ? requestIds : requestSeed.map((r) => String(r.request_id))).filter(Boolean),
            ),
        ];
        const payload = {
            mode: 'create',
            title,
            pola: String(opts.pola ?? (ids.length > 1 ? 'konsolidasi' : 'pr_langsung')),
            ...(ids.length ? { request_ids: ids } : {}),
            ...(requestSeed.length ? { request_seed: requestSeed } : {}),
            ...(sourceModuleId ? { from_module_id: sourceModuleId } : {}),
        };

        // Sumber kebenaran sync untuk form (prop tab kadang belum terbaca di onMounted).
        if (ids.length || requestSeed.length) {
            pendingProcReqCreateSeed = { ...payload, t: Date.now() };
            try {
                sessionStorage.setItem(PROC_REQ_EDIT_SEED_KEY, JSON.stringify(pendingProcReqCreateSeed));
            } catch {
                /* ignore quota / private mode */
            }
        } else {
            pendingProcReqCreateSeed = null;
        }

        modulesStore.openModule(
            { module_id: 'procurement-paket-edit', name: title, icon: 'pi pi-plus' },
            false,
            payload,
            true,
        );
    }

    return { openProcReqCreate, openProcReqEdit };
}
