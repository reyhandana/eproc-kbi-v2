/**
 * Angka murni KPI portofolio kontrak — tanpa query.
 * Persen pembayaran dan persen progres dihitung terpisah.
 */

import { kontrakPolaLabel } from './eprocContractClosureHelpers.js';

/** Jendela "hampir jatuh tempo" dalam hari. */
export const DUE_SOON_DAYS = 30;

/** Nama bulan singkat untuk seri tren tahunan. */
export const BULAN_INDONESIA = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Status kontrak yang dihitung selesai. */
export const COMPLETED_CONTRACT_STATUSES = ['completed', 'closed', 'expired'] as const;

/** Kunci urutan aman daftar kontrak terbaru. */
export const CONTRACT_DASHBOARD_SORT_COLUMNS = {
    created_at: 'c.created_at',
    nomor: 'c.contract_nomor',
    judul: 'c.contract_title',
    vendor: 'v.vendor_nama',
    nilai: 'nilai',
    status: 'c.contract_status',
} as const;

/** Sumber data dashboard. */
export type ContractDashboardSource = 'live' | 'dummy';

/** Filter enrichment dashboard kontrak. */
export type ContractDashboardFilter = {
    tahun: number;
    status: string;
    pola: string;
    q: string;
    sort_field: string;
    sort_order: 'asc' | 'desc';
};

/** Kartu portofolio kontrak dalam tahun terpilih. */
export type ContractPortfolio = {
    total_dokumen: number;
    total_nilai: number;
    draft: number;
    aktif: number;
    akan_berakhir: number;
    selesai: number;
};

/** Satu titik tren bulanan. */
export type ContractTrendRow = {
    bulan: string;
    jumlah: number;
    nilai: number;
};

/** Komposisi pola penutupan kontrak. */
export type ContractPatternRow = {
    pola: string;
    label: string;
    jumlah: number;
    nilai: number;
};

/** Baris kontrak ringkas untuk widget baru. */
export type ContractDashboardRow = {
    contract_id: string;
    contract_nomor: string;
    contract_title: string;
    vendor_nama: string;
    status: string;
    pola: string;
    pola_label: string;
    nilai: number;
    contract_selesai: string | null;
    sisa_hari: number | null;
    alasan?: string;
};

/** Ringkasan jatuh tempo kontrak aktif. */
export type ContractDueSummary = {
    buckets: Array<{ bucket: '0_30' | '31_60' | '61_90'; label: string; jumlah: number }>;
    terdekat: ContractDashboardRow[];
};

/** Penyedia dengan nilai kontrak aktif terbesar. */
export type ActiveVendorRow = {
    vendor_id: string;
    vendor_nama: string;
    jumlah_kontrak: number;
    nilai: number;
};

/** Kartu angka portofolio. */
export type ContractKpis = {
    active: number;
    late: number;
    due_soon: number;
    completed: number;
    active_value: number;
    amendment_value: number;
    progress_plan: number | null;
    progress_actual: number | null;
    progress_gap: number | null;
    late_days_avg: number | null;
    milestones_done: number;
    milestones_late: number;
    milestones_awaiting: number;
    billed: number;
    approved: number;
    paid: number;
    outstanding: number;
    terms_due: number;
    invoices_held: number;
    bast_pending_inspection: number;
    bast_pending_approval: number;
    warranty_open: number;
    vendor_average: number | null;
    vendor_finalized: number;
    vendor_below_passing: number;
};

/** Irisan jumlah kontrak per status header. */
export type StatusSlice = {
    status: string;
    count: number;
};

/** Baris yang perlu dibuka dari dashboard. */
export type AttentionRow = {
    contract_id: string;
    contract_nomor: string;
    contract_title: string;
    vendor_nama: string;
    alasan: string;
    module_id: string;
};

/** Rata-rata nilai final per penyedia. */
export type VendorScoreRow = {
    vendor_nama: string;
    average: number | null;
    finalized: number;
};

/** Badan ringkasan sebelum penanda live/dummy. */
export type ContractDashboardBody = {
    kpis: ContractKpis;
    by_status: StatusSlice[];
    attention: AttentionRow[];
    vendor_scores: VendorScoreRow[];
    filter: ContractDashboardFilter;
    portfolio: ContractPortfolio;
    tren_nilai: ContractTrendRow[];
    komposisi_pola: ContractPatternRow[];
    perlu_perhatian: ContractDashboardRow[];
    jatuh_tempo: ContractDueSummary;
    kontrak_terbaru: { rows: ContractDashboardRow[] };
    top_vendor_aktif: ActiveVendorRow[];
};

/** Respons stats yang dibaca UI. */
export type ContractDashboardSummary = ContractDashboardBody & {
    data_source: ContractDashboardSource;
    is_dummy: boolean;
};

/** KPI nol bila tabel anak belum ada. */
export function emptyKpis(): ContractKpis {
    return {
        active: 0,
        late: 0,
        due_soon: 0,
        completed: 0,
        active_value: 0,
        amendment_value: 0,
        progress_plan: null,
        progress_actual: null,
        progress_gap: null,
        late_days_avg: null,
        milestones_done: 0,
        milestones_late: 0,
        milestones_awaiting: 0,
        billed: 0,
        approved: 0,
        paid: 0,
        outstanding: 0,
        terms_due: 0,
        invoices_held: 0,
        bast_pending_inspection: 0,
        bast_pending_approval: 0,
        warranty_open: 0,
        vendor_average: null,
        vendor_finalized: 0,
        vendor_below_passing: 0,
    };
}

/** Angka Knex/Postgres (sering string) menjadi number. */
export function toNum(value: unknown): number {
    const n = Number(value ?? 0);
    return Number.isFinite(n) ? n : 0;
}

/** Angka atau null bila agregat kosong. */
export function toNumOrNull(value: unknown): number | null {
    if (value == null || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/**
 * Progres rencana dari tanggal mulai–selesai terhadap hari ini.
 * Sebelum mulai = 0, sesudah selesai = 100, tanggal tidak urut = null.
 */
export function planPercent(start: string | null, end: string | null, today: string): number | null {
    if (!start || !end || !today) return null;
    const a = Date.parse(`${start.slice(0, 10)}T00:00:00Z`);
    const b = Date.parse(`${end.slice(0, 10)}T00:00:00Z`);
    const t = Date.parse(`${today.slice(0, 10)}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(t) || b <= a) return null;
    const ratio = Math.min(1, Math.max(0, (t - a) / (b - a)));
    return Math.round(ratio * 10000) / 100;
}

/** Selisih realisasi dikurangi rencana. Null bila salah satu belum ada. */
export function progressGap(plan: number | null, actual: number | null): number | null {
    if (plan == null || actual == null) return null;
    return Math.round((actual - plan) * 100) / 100;
}

/** Outstanding = disetujui dikurangi dibayar, tidak negatif. */
export function outstandingAmount(approved: number, paid: number): number {
    const gap = toNum(approved) - toNum(paid);
    return gap > 0 ? Math.round(gap * 100) / 100 : 0;
}

/** Rata-rata sederhana; kosong = null. */
export function average(values: readonly number[]): number | null {
    if (!values.length) return null;
    const sum = values.reduce((acc, n) => acc + n, 0);
    return Math.round((sum / values.length) * 100) / 100;
}

/** Filter aman dengan tahun berjalan sebagai fallback. */
export function parseContractDashboardFilter(
    input: Record<string, unknown> | null | undefined,
    currentYear = new Date().getFullYear(),
): ContractDashboardFilter {
    const source = input && typeof input === 'object' ? input : {};
    const requestedYear = Number(source.tahun);
    const tahun = Number.isInteger(requestedYear) && requestedYear >= 2000 && requestedYear <= 2100
        ? requestedYear
        : currentYear;
    return {
        tahun,
        status: String(source.status ?? '').trim().toLowerCase(),
        pola: String(source.pola ?? '').trim().toLowerCase(),
        q: String(source.q ?? '').trim().slice(0, 200),
        sort_field: String(source.sort_field ?? 'created_at').trim().toLowerCase(),
        sort_order: String(source.sort_order ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc',
    };
}

/** Kelompok sisa hari jatuh tempo aktif; lewat waktu dan di atas 90 tidak masuk. */
export function bucketJatuhTempo(days: number | null | undefined): '0_30' | '31_60' | '61_90' | null {
    if (!Number.isFinite(Number(days))) return null;
    const value = Number(days);
    if (value >= 0 && value <= 30) return '0_30';
    if (value >= 31 && value <= 60) return '31_60';
    if (value >= 61 && value <= 90) return '61_90';
    return null;
}

/** Draf selalu perlu perhatian; aktif perlu perhatian bila tersisa paling lama 30 hari. */
export function isContractNeedsAttention(status: unknown, daysRemaining: number | null | undefined): boolean {
    const key = String(status ?? '').trim().toLowerCase();
    if (key === 'draft') return true;
    return key === 'active' && Number.isFinite(Number(daysRemaining)) && Number(daysRemaining) <= DUE_SOON_DAYS;
}

/** Status header yang termasuk kontrak selesai. */
export function isCompletedContractStatus(status: unknown): boolean {
    return (COMPLETED_CONTRACT_STATUSES as readonly string[]).includes(String(status ?? '').trim().toLowerCase());
}

/** Label pola baku memakai SSOT; nilai kosong/asing tetap ramah pengguna. */
export function contractDashboardPatternLabel(value: unknown): string {
    const key = String(value ?? '').trim().toLowerCase();
    if (!key) return 'Belum ditentukan';
    if (['legal_handoff', 'po_spk_agreement_bast', 'simple_spk'].includes(key)) return kontrakPolaLabel(key);
    return 'Pola lainnya';
}

/** Urutan daftar terbaru hanya menerima kolom whitelist. */
export function resolveContractDashboardSort(
    field: unknown,
    order: unknown,
): { column: string; dir: 'asc' | 'desc' } {
    const key = String(field ?? '').trim().toLowerCase();
    const safeKey = Object.prototype.hasOwnProperty.call(CONTRACT_DASHBOARD_SORT_COLUMNS, key)
        ? key as keyof typeof CONTRACT_DASHBOARD_SORT_COLUMNS
        : 'created_at';
    return {
        column: CONTRACT_DASHBOARD_SORT_COLUMNS[safeKey],
        dir: String(order ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc',
    };
}
