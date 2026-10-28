import { isJenisKontrakLumpsum } from '../_shared/eprocRequestHelpers.js';

/** Pesan user-facing modul request-summary. */
export const SUMMARY_MSG = {
    NOT_AVAILABLE: 'Fitur Summary Kebutuhan belum tersedia. Hubungi administrator.',
    CHECK_FAILED: 'Filter atau parameter tidak valid.',
    TENANT_MISSING: 'Instansi pada penempatan jabatan Anda belum terpasang. Hubungi administrator.',
} as const;

/** Filter jenis kontrak UI. */
export type JenisKontrakFilter = 'semua' | 'lumpsum' | 'rincian';

/** Label jenis baris untuk pengguna. */
export function jenisBarisLabel(jenisKontrak: unknown): string {
    return isJenisKontrakLumpsum(jenisKontrak) ? 'Lumpsum' : 'Rincian';
}

/** Whitelist urutan kolom list. */
const SORT_MAP: Record<string, string> = {
    nomor: 'r.request_nomor',
    tanggal: 'r.request_tanggal',
    unit: 'org.organisasi_nama',
    judul: 'r.request_judul',
    status: 'r.request_status',
    lingkup: 'l.request_lingkup_nama',
    item: 'li.request_lingkup_item_nama',
    qty: 'li.request_lingkup_item_qty',
    harga: 'li.request_lingkup_item_harga_satuan',
    subtotal: 'li.request_lingkup_item_subtotal',
    updated: 'r.updated_at',
};

/** Resolve sort_field/sort_order ke kolom SQL aman. */
export function resolveSummarySort(
    sortField: unknown,
    sortOrder: unknown,
    opts?: { hasUnit?: boolean; hasNomor?: boolean; hasTanggal?: boolean },
): { column: string; dir: 'asc' | 'desc' } | null {
    const key = String(sortField ?? '').trim();
    if (!key || !SORT_MAP[key]) return null;
    if (key === 'unit' && !opts?.hasUnit) return null;
    if (key === 'nomor' && !opts?.hasNomor) return null;
    if (key === 'tanggal' && !opts?.hasTanggal) return null;
    const dir = String(sortOrder ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column: SORT_MAP[key], dir };
}

/** Parse filter jenis kontrak. */
export function parseJenisKontrakFilter(raw: unknown): JenisKontrakFilter {
    const v = String(raw ?? '').trim().toLowerCase();
    if (v === 'lumpsum' || v === 'lumsum') return 'lumpsum';
    if (v === 'rincian' || v === 'non_lumpsum' || v === 'item') return 'rincian';
    return 'semua';
}

export { isJenisKontrakLumpsum };
