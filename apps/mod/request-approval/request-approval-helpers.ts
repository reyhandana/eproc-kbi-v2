export {
    decisionMessage,
    KEPUTUSAN,
    mapDecideError,
    parseCatatan,
    parseKeputusan,
    parseNextRouting,
    REQUEST_APPROVAL_MSG,
    type Keputusan,
} from '../_shared/eprocRequestApprovalInbox.js';

/** Filter status tugas pada daftar: satu status, semua, atau `selesai` (semua yang sudah diputuskan). */
export type ApprovalStatusFilter =
    | 'menunggu'
    | 'tertunda'
    | 'disetujui'
    | 'ditolak'
    | 'dikembalikan'
    | 'selesai'
    | 'semua';

export { mapWmeTaskStatusUi } from '../_shared/eprocRequestApprovalInbox.js';

/** Filter status daftar; tidak dikenal / kosong → `semua`. */
export function parseApprovalStatus(raw: unknown): ApprovalStatusFilter {
    const v = String(raw ?? '').trim().toLowerCase();
    if (
        v === 'menunggu' ||
        v === 'disetujui' ||
        v === 'ditolak' ||
        v === 'dikembalikan' ||
        v === 'selesai' ||
        v === 'semua'
    ) {
        return v;
    }
    return 'semua';
}

/** Kolom urut daftar yang diizinkan (kunci UI → kolom SQL). */
export const APPROVAL_SORT_COLUMNS = {
    judul: 'r.request_judul',
    unit: 'org.organisasi_nama',
    konseptor: 'u.nama',
    diajukan: 'i.created_at',
    anggaran: 'r.request_pagu',
    /** Alias lama — tetap urut pagu. */
    hps: 'r.request_pagu',
    status: 't.status',
} as const;

/** Urutan daftar: kunci whitelist + arah; tidak dikenal → null (urutan default). */
export function resolveApprovalSort(
    field: unknown,
    order: unknown,
    hasOrgJoin = true,
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(field ?? '').trim().toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(APPROVAL_SORT_COLUMNS, key)) {
        return null;
    }
    if (key === 'unit' && !hasOrgJoin) {
        return null;
    }
    const dir = String(order ?? '').trim().toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column: APPROVAL_SORT_COLUMNS[key as keyof typeof APPROVAL_SORT_COLUMNS], dir };
}
