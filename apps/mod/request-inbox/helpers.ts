import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan user-facing modul request-inbox. */
export const INBOX_MSG = {
    NOT_AVAILABLE: 'Fitur Request Masuk belum tersedia. Hubungi administrator.',
    NOT_FOUND: 'Purchase Request tidak ditemukan atau belum disetujui.',
    NOT_APPROVED: 'Hanya Purchase Request yang sudah disetujui yang dapat diproses di sini.',
    ALREADY_READY: 'Purchase Request ini sudah ditandai siap dikonsolidasi.',
    ALREADY_ALLOCATED: 'Purchase Request ini sudah dialokasikan ke permintaan pengadaan.',
    CHECK_FAILED: 'Filter atau parameter tidak valid.',
    TENANT_MISSING: 'Instansi pada penempatan jabatan Anda belum terpasang. Hubungi administrator.',
} as const;

/** Kode status inbox (turunan UI). */
export type InboxStatus = 'menunggu_review' | 'siap_dikonsolidasi' | 'diproses';

/** Label status untuk pengguna. */
export const INBOX_STATUS_LABEL: Record<InboxStatus, string> = {
    menunggu_review: 'Menunggu Review',
    siap_dikonsolidasi: 'Siap Dikonsolidasi',
    diproses: 'Dalam Pengadaan',
};

/** Urutan tab filter status. */
export const INBOX_STATUS_ORDER: InboxStatus[] = ['menunggu_review', 'siap_dikonsolidasi', 'diproses'];

/** Nada warna badge. */
export const INBOX_STATUS_TONE: Record<InboxStatus, string> = {
    menunggu_review: 'warn',
    siap_dikonsolidasi: 'active',
    diproses: 'info',
};

/** Ikon badge. */
export const INBOX_STATUS_ICON: Record<InboxStatus, string> = {
    menunggu_review: 'pi pi-clock',
    siap_dikonsolidasi: 'pi pi-check-circle',
    diproses: 'pi pi-sync',
};

/**
 * Turunkan status inbox dari flag review + status alokasi qty.
 * Alokasi aktif mengalahkan review (PR sudah masuk ProcReq).
 */
export function resolveInboxStatus(
    reviewedAt: unknown,
    alokasi: 'belum' | 'sebagian' | 'penuh' | string,
): InboxStatus {
    if (alokasi === 'sebagian' || alokasi === 'penuh') return 'diproses';
    if (reviewedAt != null && String(reviewedAt).trim() !== '') return 'siap_dikonsolidasi';
    return 'menunggu_review';
}

/** Boleh dicentang untuk buat draft ProcReq. */
export function canSelectForConsolidate(inboxStatus: InboxStatus): boolean {
    return inboxStatus === 'siap_dikonsolidasi';
}

/** Boleh ditandai siap (belum review, belum alokasi). */
export function canMarkReady(inboxStatus: InboxStatus): boolean {
    return inboxStatus === 'menunggu_review';
}

/** Whitelist urutan kolom list. */
const SORT_MAP: Record<string, string> = {
    nomor: 'r.request_nomor',
    tanggal: 'r.request_tanggal',
    judul: 'r.request_judul',
    unit: 'org.organisasi_nama',
    prioritas: 'r.request_prioritas',
    estimasi: 'r.request_hps',
    status: 'r.request_reviewed_at',
    updated: 'r.updated_at',
};

/** Resolve sort_field/sort_order ke kolom SQL aman. */
export function resolveInboxSort(
    sortField: unknown,
    sortOrder: unknown,
    opts?: { hasUnit?: boolean; hasNomor?: boolean; hasTanggal?: boolean; hasPrioritas?: boolean },
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(sortField ?? '').trim();
    if (!key || !SORT_MAP[key]) return null;
    if (key === 'unit' && !opts?.hasUnit) return null;
    if (key === 'nomor' && !opts?.hasNomor) return null;
    if (key === 'tanggal' && !opts?.hasTanggal) return null;
    if (key === 'prioritas' && !opts?.hasPrioritas) return null;
    const dir = String(sortOrder ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column: SORT_MAP[key], dir };
}

/** Parse daftar UUID request_id dari payload. */
export function parseRequestIds(raw: unknown): string[] {
    const arr = Array.isArray(raw) ? raw : raw != null ? [raw] : [];
    const ids: string[] = [];
    for (const v of arr) {
        const id = String(v ?? '').trim();
        if (!/^[0-9a-f-]{36}$/i.test(id)) {
            throw errValidate(INBOX_MSG.CHECK_FAILED);
        }
        if (!ids.includes(id)) ids.push(id);
    }
    return ids;
}

/** Label prioritas tampilan (fallback nilai mentah). */
export function prioritasLabel(raw: unknown): string {
    const v = String(raw ?? '').trim();
    if (!v) return '—';
    const map: Record<string, string> = {
        tinggi: 'Tinggi',
        sedang: 'Sedang',
        rendah: 'Rendah',
        normal: 'Normal',
        mendesak: 'Mendesak',
        'sangat mendesak': 'Sangat Mendesak',
    };
    return map[v.toLowerCase()] || v;
}

/** Nada warna prioritas. */
export function prioritasTone(raw: unknown): string {
    const v = String(raw ?? '').trim().toLowerCase();
    if (v === 'tinggi' || v === 'sangat mendesak' || v === 'mendesak') return 'warn';
    return 'inactive';
}
