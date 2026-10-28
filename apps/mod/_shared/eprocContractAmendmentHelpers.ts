import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi addendum untuk pengguna. */
export const AMENDMENT_MSG = {
    NOT_AVAILABLE: 'Data addendum belum tersedia.',
    NOT_FOUND: 'Addendum tidak ditemukan.',
    CONTRACT_PHASE: 'Addendum hanya dapat diproses pada kontrak yang sedang berjalan.',
    VENDOR: 'Penyedia tidak dapat mengubah addendum kontrak.',
    VENDOR_UNLINKED: 'Akun Anda belum terhubung dengan data penyedia. Hubungi pengelola pengadaan.',
    DECIDE_DENIED: 'Anda tidak dapat memutuskan addendum.',
    SUBMIT_DENIED: 'Anda tidak dapat mengajukan addendum.',
    STATUS: 'Status addendum tidak memungkinkan aksi ini.',
    DECISION: 'Keputusan addendum tidak dikenal.',
    REASON: 'Alasan addendum wajib diisi.',
    REASON_LONG: 'Alasan addendum terlalu panjang.',
    DATE: 'Tanggal tidak valid.',
    DELTA: 'Perubahan nilai tidak valid.',
    VALUE: 'Nilai kontrak tidak valid.',
    VALUE_NEGATIVE: 'Nilai berjalan tidak boleh menjadi negatif.',
    VALUE_UNAVAILABLE: 'Nilai berjalan kontrak belum tersedia.',
    BELOW_PAID: 'Nilai berjalan baru lebih kecil dari pembayaran yang sudah lunas.',
    URL: 'Tautan dokumen harus berupa alamat http atau https.',
    URL_LONG: 'Tautan dokumen terlalu panjang.',
    NOMOR: 'Nomor addendum tidak valid.',
    NOMOR_USED: 'Nomor addendum ini sudah dipakai pada kontrak yang sama.',
    MILESTONE: 'Milestone yang terdampak tidak ditemukan.',
    TERM: 'Termin yang terdampak tidak ditemukan.',
} as const;

/** Status addendum. Pengajuan langsung `submitted`; draf disiapkan bila nanti ada simpan sementara. */
export const AMENDMENT_STATUSES = ['draft', 'submitted', 'approved', 'rejected'] as const;

/** Status kontrak yang masih boleh diubah lewat addendum. */
const AMENDABLE_CONTRACT = new Set(['active', 'suspended']);

/** Toleransi sen setelah pembulatan dua desimal. */
const MONEY_TOLERANCE = 0.01;

/** Tanggal kalender tanpa jam. */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** UUID baris milestone atau termin. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Nomor dokumen addendum yang diketik pengguna. */
const NOMOR_RE = /^[A-Za-z0-9][A-Za-z0-9./_-]{0,63}$/;

/** Batas alasan agar isian form tidak menumpuk. */
const REASON_MAX = 4000;

/** Batas tautan dokumen. */
const URL_MAX = 2000;

/** Satu tanggal jatuh tempo yang boleh digeser, tanpa menambah atau menghapus baris. */
export type AmendmentScheduleTouch = {
    id: string;
    due: string;
};

/** Baris jadwal yang sudah ada pada kontrak. */
export type AmendmentScheduleRow = {
    id: string;
    due: string | null;
};

/** Histori yang wajib tetap utuh saat nilai berjalan berubah. */
export type AmendmentHistory = {
    payments: readonly unknown[];
    progress: readonly unknown[];
    invoices: readonly unknown[];
    bast: readonly unknown[];
    versions: readonly unknown[];
};

/** Baseline nilai dan jadwal sebelum persetujuan. */
export type AmendmentBaseline = {
    initialValue: number;
    currentValue: number;
    endDate: string | null;
    milestones: readonly AmendmentScheduleRow[];
    terms: readonly AmendmentScheduleRow[];
    history: AmendmentHistory;
};

/** Perubahan yang diterapkan hanya bila addendum disetujui. */
export type AmendmentChange = {
    valueDelta: number;
    endDate?: string | null;
    milestoneDue?: readonly AmendmentScheduleTouch[];
    termDue?: readonly AmendmentScheduleTouch[];
    paidAmount?: number | null;
};

/** Dampak yang dicatat, bukan penghapusan histori. */
export type AmendmentImpact = {
    valueDelta: number;
    milestonesTouched: number;
    termsTouched: number;
    paymentCount: number;
    progressCount: number;
    invoiceCount: number;
    bastCount: number;
    versionCount: number;
};

/** Hasil murni persetujuan: nilai awal tetap, nilai berjalan bergeser, histori sama. */
export type ApprovedAmendmentResult = {
    initialValue: number;
    currentValue: number;
    endDate: string | null;
    milestones: AmendmentScheduleRow[];
    terms: AmendmentScheduleRow[];
    history: AmendmentHistory;
    impact: AmendmentImpact;
};

/** Isian ajuan addendum setelah dinormalisasi. */
export type AmendmentDraft = {
    nomor: string | null;
    alasan: string;
    efektif: string;
    delta: number;
    url: string | null;
    selesai: string | null;
    milestones: AmendmentScheduleTouch[];
    terms: AmendmentScheduleTouch[];
};

/** Jadwal yang disimpan bersama addendum sampai disetujui. */
export type AmendmentSchedule = {
    endDate: string | null;
    milestones: AmendmentScheduleTouch[];
    terms: AmendmentScheduleTouch[];
};

/** Bulatkan uang ke dua desimal. */
function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Angka uang berhingga, atau galat pengguna. */
function parseMoney(value: unknown, message: string): number {
    const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    if (!Number.isFinite(parsed) || Math.abs(parsed) >= 1e16) throw errValidate(message);
    return round2(parsed);
}

/** Tanggal ISO atau null bila kosong. */
function optionalDate(value: unknown): string | null {
    if (value == null || String(value).trim() === '') return null;
    const day = String(value).slice(0, 10);
    if (!ISO_DATE_RE.test(day)) throw errValidate(AMENDMENT_MSG.DATE);
    return day;
}

/** Tanggal wajib. */
function requireDate(value: unknown): string {
    const day = optionalDate(value);
    if (!day) throw errValidate(AMENDMENT_MSG.DATE);
    return day;
}

/** Geser jatuh tempo hanya untuk baris yang sudah ada. */
function indexTouches(
    touches: readonly AmendmentScheduleTouch[],
    rows: readonly AmendmentScheduleRow[],
    message: string,
): Map<string, string> {
    const known = new Set(rows.map((row) => row.id));
    const due = new Map<string, string>();
    for (const touch of touches) {
        if (!known.has(touch.id) || due.has(touch.id)) throw errValidate(message);
        due.set(touch.id, touch.due);
    }
    return due;
}

/** Salin jadwal dan timpa tanggal yang diajukan, tanpa menambah atau membuang baris. */
function applyTouches(
    rows: readonly AmendmentScheduleRow[],
    due: Map<string, string>,
): AmendmentScheduleRow[] {
    return rows.map((row) => {
        const next = due.get(row.id);
        return next === undefined ? { id: row.id, due: row.due } : { id: row.id, due: next };
    });
}

/** Daftar sentuhan jadwal dari payload. */
function parseTouches(value: unknown, message: string): AmendmentScheduleTouch[] {
    if (value == null || value === '') return [];
    if (!Array.isArray(value)) throw errValidate(message);
    const seen = new Set<string>();
    return value.map((item) => {
        if (!item || typeof item !== 'object') throw errValidate(message);
        const row = item as Record<string, unknown>;
        const id = String(row.id ?? row.contract_milestone_id ?? row.contract_payment_term_id ?? '').trim();
        if (!UUID_RE.test(id) || seen.has(id)) throw errValidate(message);
        seen.add(id);
        return { id, due: requireDate(row.due ?? row.jatuh_tempo) };
    });
}

/**
 * Kontrak berjalan atau ditangguhkan masih boleh diubah lewat addendum.
 * Status lain (draf, selesai, ditutup) ditolak.
 */
export function canAmendContractStatus(status: string | null | undefined): boolean {
    return AMENDABLE_CONTRACT.has(String(status ?? '').trim().toLowerCase());
}

/** Keputusan form: setujui atau tolak. */
export function parseAmendmentDecision(value: unknown): 'approve' | 'reject' {
    const raw = String(value ?? 'approve').trim().toLowerCase();
    if (raw === 'approve' || raw === 'setujui') return 'approve';
    if (raw === 'reject' || raw === 'tolak') return 'reject';
    throw errValidate(AMENDMENT_MSG.DECISION);
}

/**
 * Hanya addendum yang sedang menunggu yang boleh diputuskan.
 * Mengembalikan status berikutnya tanpa menyentuh nilai kontrak.
 */
export function nextAmendmentStatus(current: string | null | undefined, decision: 'approve' | 'reject'): 'approved' | 'rejected' {
    if (String(current ?? '').trim().toLowerCase() !== 'submitted') throw errValidate(AMENDMENT_MSG.STATUS);
    return decision === 'approve' ? 'approved' : 'rejected';
}

/** Validasi isian ajuan sebelum disimpan. Nilai berjalan belum diubah di sini. */
export function parseAmendmentSubmit(params: Record<string, unknown>): AmendmentDraft {
    const alasan = String(params.reason ?? params.alasan ?? params.contract_amendment_alasan ?? '').trim();
    if (!alasan) throw errValidate(AMENDMENT_MSG.REASON);
    if (alasan.length > REASON_MAX) throw errValidate(AMENDMENT_MSG.REASON_LONG);

    const nomorRaw = String(params.amendment_number ?? params.nomor ?? params.contract_amendment_nomor ?? '').trim();
    if (nomorRaw && !NOMOR_RE.test(nomorRaw)) throw errValidate(AMENDMENT_MSG.NOMOR);

    const urlRaw = String(params.document_url ?? params.url ?? params.contract_amendment_url ?? '').trim();
    if (urlRaw.length > URL_MAX) throw errValidate(AMENDMENT_MSG.URL_LONG);
    if (urlRaw && !/^https?:\/\//i.test(urlRaw)) throw errValidate(AMENDMENT_MSG.URL);

    return {
        nomor: nomorRaw || null,
        alasan,
        efektif: requireDate(params.effective_date ?? params.efektif ?? params.contract_amendment_efektif),
        delta: parseMoney(params.value_delta ?? params.delta ?? params.contract_amendment_delta, AMENDMENT_MSG.DELTA),
        url: urlRaw || null,
        selesai: optionalDate(params.end_date ?? params.selesai ?? params.contract_selesai),
        milestones: parseTouches(params.milestones ?? params.milestone_due, AMENDMENT_MSG.MILESTONE),
        terms: parseTouches(params.terms ?? params.term_due, AMENDMENT_MSG.TERM),
    };
}

/** Jadwal tersimpan (JSON) menjadi tanggal selesai dan sentuhan milestone/termin. */
export function readAmendmentSchedule(value: unknown): AmendmentSchedule {
    let raw = value;
    if (typeof raw === 'string' && raw.trim()) {
        try {
            raw = JSON.parse(raw) as unknown;
        } catch {
            throw errValidate(AMENDMENT_MSG.DATE);
        }
    }
    if (raw == null || raw === '') return { endDate: null, milestones: [], terms: [] };
    if (typeof raw !== 'object') throw errValidate(AMENDMENT_MSG.DATE);
    const row = raw as Record<string, unknown>;
    return {
        endDate: optionalDate(row.end_date ?? row.endDate),
        milestones: parseTouches(row.milestones, AMENDMENT_MSG.MILESTONE),
        terms: parseTouches(row.terms, AMENDMENT_MSG.TERM),
    };
}

/**
 * Terapkan addendum yang disetujui.
 * `initialValue` tidak berubah. `currentValue` bergeser sebesar delta.
 * Array histori dikembalikan apa adanya — progres, tagihan, BAST, dan versi tidak dibuang.
 * Milestone dan termin hanya digeser tanggalnya bila id-nya ada di jadwal.
 */
export function applyApprovedAmendment(baseline: AmendmentBaseline, change: AmendmentChange): ApprovedAmendmentResult {
    const initialValue = parseMoney(baseline.initialValue, AMENDMENT_MSG.VALUE);
    const currentValue = parseMoney(baseline.currentValue, AMENDMENT_MSG.VALUE);
    const valueDelta = parseMoney(change.valueDelta, AMENDMENT_MSG.DELTA);
    const nextValue = round2(currentValue + valueDelta);
    if (nextValue < -MONEY_TOLERANCE) throw errValidate(AMENDMENT_MSG.VALUE_NEGATIVE);

    const paid = change.paidAmount == null ? null : parseMoney(change.paidAmount, AMENDMENT_MSG.VALUE);
    if (paid != null && nextValue + MONEY_TOLERANCE < paid) throw errValidate(AMENDMENT_MSG.BELOW_PAID);

    const milestoneDue = indexTouches(change.milestoneDue ?? [], baseline.milestones, AMENDMENT_MSG.MILESTONE);
    const termDue = indexTouches(change.termDue ?? [], baseline.terms, AMENDMENT_MSG.TERM);
    const milestones = applyTouches(baseline.milestones, milestoneDue);
    const terms = applyTouches(baseline.terms, termDue);
    const endDate = change.endDate === undefined ? baseline.endDate : change.endDate;

    return {
        initialValue,
        currentValue: nextValue,
        endDate,
        milestones,
        terms,
        history: baseline.history,
        impact: {
            valueDelta,
            milestonesTouched: milestoneDue.size,
            termsTouched: termDue.size,
            paymentCount: baseline.history.payments.length,
            progressCount: baseline.history.progress.length,
            invoiceCount: baseline.history.invoices.length,
            bastCount: baseline.history.bast.length,
            versionCount: baseline.history.versions.length,
        },
    };
}
