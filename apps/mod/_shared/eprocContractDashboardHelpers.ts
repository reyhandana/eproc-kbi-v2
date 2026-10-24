/**
 * Angka murni KPI portofolio kontrak — tanpa query.
 * Persen pembayaran dan persen progres dihitung terpisah.
 */

/** Jendela "hampir jatuh tempo" dalam hari. */
export const DUE_SOON_DAYS = 30;

/** Sumber data dashboard. */
export type ContractDashboardSource = 'live' | 'dummy';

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
