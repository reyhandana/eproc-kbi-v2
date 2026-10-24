import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi termin dan pembayaran untuk pengguna. */
export const PAYMENT_MSG = {
    TERM_MATCH: 'Total jadwal termin harus sama dengan nilai kontrak yang berlaku.',
    TERM_OVER: 'Total jadwal termin melebihi nilai kontrak yang berlaku.',
    TERM_AMOUNT: 'Nilai atau persentase termin tidak valid.',
    TERM_VALUE: 'Nilai kontrak yang berlaku tidak valid.',
    TERM_TYPE: 'Jenis termin tidak dikenal.',
    TERM_STATUS: 'Status termin tidak memungkinkan aksi ini.',
    INVOICE_STATUS: 'Status tagihan tidak memungkinkan aksi ini.',
    PAYMENT_STATUS: 'Status pembayaran tidak dikenal atau tidak dapat diubah ke status itu.',
    EXTERNAL_BIND: 'ID transaksi eksternal ini sudah terhubung ke tagihan lain.',
    EXTERNAL_REQUIRED: 'ID transaksi eksternal wajib diisi.',
    PAID_OVER: 'Jumlah pembayaran melebihi nilai tagihan yang disetujui.',
    PAID_AMOUNT: 'Jumlah pembayaran tidak valid.',
    APPROVED_AMOUNT: 'Nilai yang disetujui tidak boleh melebihi yang ditagihkan.',
    CLAIM_OVER: 'Nilai tagihan melebihi sisa nilai termin.',
    CLAIM_REQUIRED: 'Nilai tagihan wajib diisi.',
    INVOICE_NO: 'Nomor tagihan wajib diisi.',
    INVOICE_DATE: 'Tanggal tagihan wajib diisi.',
    DATE_INVALID: 'Tanggal tidak valid.',
    DECISION_UNKNOWN: 'Keputusan tagihan tidak dikenal.',
    REQUIREMENT_TYPE: 'Jenis syarat pencairan tidak dikenal.',
    NOT_FOUND: 'Data pembayaran tidak ditemukan.',
    NOT_AVAILABLE: 'Data pembayaran belum tersedia.',
    CONTRACT_NOT_FOUND: 'Kontrak tidak ditemukan.',
    TERM_NOT_FOUND: 'Termin tidak ditemukan.',
    INVOICE_NOT_FOUND: 'Tagihan tidak ditemukan.',
    INVOICE_OPEN: 'Masih ada tagihan yang belum selesai pada termin ini.',
    APPROVE_FIRST: 'Pembayaran hanya dapat dicatat pada tagihan yang sudah disetujui.',
    OWN_ONLY: 'Anda hanya dapat melihat kontrak penyedia Anda.',
    PIC_ONLY: 'Anda hanya dapat melihat kontrak yang menjadi tanggung jawab Anda.',
    VENDOR_SETUP: 'Penyedia tidak dapat mengatur jadwal termin.',
    DECIDE_DENIED: 'Anda tidak dapat memutuskan tagihan.',
    SYNC_DENIED: 'Anda tidak dapat mencatat pembayaran.',
    SUBMIT_DENIED: 'Anda tidak dapat mengajukan tagihan.',
    EDIT_DENIED: 'Anda tidak dapat mengatur termin.',
    CONTRACT_ACTIVE: 'Tagihan hanya dapat diajukan pada kontrak yang sedang berjalan.',
    TERM_PHASE: 'Termin hanya dapat diatur pada kontrak yang masih draf atau berjalan.',
    NOTE_LONG: 'Catatan terlalu panjang.',
    URUTAN: 'Urutan termin tidak valid.',
    TENANT: 'Organisasi pada akun Anda belum lengkap. Hubungi administrator.',
    VENDOR_UNLINKED: 'Akun penyedia belum terhubung ke data vendor.',
    SOFT_PREFIX: 'Syarat pencairan berikut belum terpenuhi dan dicatat sebagai catatan, bukan penolakan:',
    REQUIREMENT_UNMET: 'Tagihan tidak dapat disetujui karena syarat pencairan belum terpenuhi:',
    OVERRIDE_NOTE: 'Catatan wajib diisi bila menyetujui tagihan meski syarat belum terpenuhi.',
} as const;

/** Status termin sesuai requirement §7.4. */
export const TERM_STATUSES = [
    'scheduled',
    'eligible',
    'invoiced',
    'partially_paid',
    'paid',
    'on_hold',
] as const;

/** Status tagihan sesuai requirement §7.4. */
export const INVOICE_STATUSES = [
    'draft',
    'submitted',
    'under_review',
    'revision_required',
    'approved',
    'rejected',
    'cancelled',
] as const;

/** Status pembayaran sesuai requirement §7.4. */
export const PAYMENT_STATUSES = ['pending', 'processing', 'paid', 'failed', 'reversed'] as const;

/** Jenis termin pada jadwal. */
export const TERM_TYPES = ['advance', 'term', 'retention', 'other'] as const;

/** Jenis syarat. BAST, progres, dan milestone dikunci saat tagihan disetujui. */
export const REQUIREMENT_TYPES = ['milestone', 'progress', 'bast', 'document', 'manual'] as const;

/** Keputusan tagihan dari keuangan. */
export const INVOICE_DECISIONS = ['approve', 'revision', 'reject', 'cancel'] as const;

/** Satu baris jadwal untuk rekonsiliasi nilai. */
export type TermAmountInput = {
    tipe?: string | null;
    nilai?: number | string | null;
    persen?: number | string | null;
};

/** Syarat pencairan beserta bukti dari BAST, progres, milestone, atau dokumen. */
export type RequirementCheckInput = {
    tipe?: string | null;
    /** Status yang tercatat pada baris syarat. */
    status?: string | null;
    /** Status entitas yang dirujuk. Kosong bila belum ada. */
    evidence_status?: string | null;
};

/** Hasil gerbang persetujuan tagihan. */
export type ApprovalGate = {
    unmet: string[];
    overridden: boolean;
};

/** Masukan penurunan status termin setelah sinkron bayar. */
export type DeriveTermInput = {
    current?: string | null;
    approvedAmount?: number | string | null;
    paidAmount?: number | string | null;
    hasActiveInvoice?: boolean;
};

/** Toleransi sen setelah pembulatan dua desimal. */
const MONEY_TOLERANCE = 0.01;

/** Status syarat yang dianggap sudah terpenuhi pada catatan manual atau dokumen. */
const REQUIREMENT_MET = new Set(['met', 'fulfilled', 'approved', 'verified', 'completed', 'waived']);

/** Label singkat jenis syarat pada pesan penolakan. */
const REQUIREMENT_GAP_LABEL: Record<string, string> = {
    milestone: 'milestone',
    progress: 'progres',
    bast: 'BAST',
    document: 'dokumen',
    manual: 'syarat manual',
};

/** Kolom urutan daftar termin yang diizinkan. */
const TERM_SORT: Record<string, string> = {
    urutan: 't.contract_payment_term_urutan',
    jatuh_tempo: 't.contract_payment_term_jatuh_tempo',
    nilai: 't.contract_payment_term_nilai',
    status: 't.contract_payment_term_status',
    tipe: 't.contract_payment_term_tipe',
};

/** Kolom urutan daftar tagihan yang diizinkan. */
const INVOICE_SORT: Record<string, string> = {
    tanggal: 'r.payment_request_tanggal',
    nomor: 'r.payment_request_nomor',
    klaim: 'r.payment_request_klaim',
    status: 'r.payment_request_status',
    created_at: 'r.created_at',
};

/** Kolom urutan daftar pembayaran yang diizinkan. */
const PAYMENT_SORT: Record<string, string> = {
    dibayar: 'p.payment_transaction_dibayar_pada',
    nilai: 'p.payment_transaction_nilai',
    status: 'p.payment_transaction_status',
    created_at: 'p.created_at',
};

/** Transisi pembayaran yang diizinkan, selain status yang sama. */
const PAYMENT_EDGES: Record<string, readonly string[]> = {
    '': ['pending', 'processing', 'paid', 'failed'],
    pending: ['processing', 'paid', 'failed'],
    processing: ['pending', 'paid', 'failed'],
    paid: ['reversed'],
    failed: ['pending', 'processing'],
    reversed: [],
};

/** Bulatkan uang ke dua desimal. */
function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Angka uang tidak negatif. */
function parseMoney(value: unknown, message: string): number {
    const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    if (!Number.isFinite(parsed) || parsed < 0) throw errValidate(message);
    return round2(parsed);
}

/** Nilai kontrak yang berlaku. */
function parseCurrentValue(value: unknown): number {
    return parseMoney(value, PAYMENT_MSG.TERM_VALUE);
}

/** Jenis termin yang dikenal; kosong dianggap termin biasa. */
function termType(value: string | null | undefined): string {
    const raw = String(value ?? '').trim() || 'term';
    if (!(TERM_TYPES as readonly string[]).includes(raw)) throw errValidate(PAYMENT_MSG.TERM_TYPE);
    return raw;
}

/** Nilai satu baris: nominal menang atas persentase. */
function lineAmount(row: TermAmountInput, currentValue: number): number {
    if (row.nilai != null && String(row.nilai).trim() !== '') {
        return parseMoney(row.nilai, PAYMENT_MSG.TERM_AMOUNT);
    }
    if (row.persen != null && String(row.persen).trim() !== '') {
        const percent = parseMoney(row.persen, PAYMENT_MSG.TERM_AMOUNT);
        if (percent > 100) throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
        return round2((currentValue * percent) / 100);
    }
    throw errValidate(PAYMENT_MSG.TERM_AMOUNT);
}

/** Jumlah nilai jenis termin biasa. Uang muka, retensi, dan lain-lain di luar rekonsiliasi. */
export function sumScheduleTermAmounts(terms: readonly TermAmountInput[], currentValue: number): number {
    const base = parseCurrentValue(currentValue);
    let sum = 0;
    for (const row of terms) {
        if (termType(row.tipe) !== 'term') continue;
        sum = round2(sum + lineAmount(row, base));
    }
    return sum;
}

/**
 * Total jadwal jenis termin harus sama dengan nilai berjalan.
 * Uang muka, retensi, dan jenis lain dijelaskan terpisah sehingga tidak dijumlahkan.
 */
export function assertTermTotalsMatchCurrentValue(
    terms: readonly TermAmountInput[],
    currentValue: number,
): void {
    const base = parseCurrentValue(currentValue);
    const sum = sumScheduleTermAmounts(terms, base);
    const hasTerm = terms.some((row) => termType(row.tipe) === 'term');
    if (!hasTerm || Math.abs(sum - base) > MONEY_TOLERANCE) {
        throw errValidate(PAYMENT_MSG.TERM_MATCH);
    }
}

/** Jadwal boleh belum penuh, tetapi tidak boleh melebihi nilai berjalan. */
export function assertTermTotalsWithinCurrentValue(
    terms: readonly TermAmountInput[],
    currentValue: number,
): void {
    const base = parseCurrentValue(currentValue);
    const sum = sumScheduleTermAmounts(terms, base);
    if (sum - base > MONEY_TOLERANCE) throw errValidate(PAYMENT_MSG.TERM_OVER);
}

/**
 * ID eksternal unik per organisasi boleh diperbarui pada tagihan yang sama.
 * ID yang sudah terikat tagihan lain ditolak.
 */
export function assertExternalTransactionBind(
    existingRequestId: string | null | undefined,
    incomingRequestId: string,
): void {
    const existing = String(existingRequestId ?? '').trim();
    const incoming = String(incomingRequestId ?? '').trim();
    if (!incoming) throw errValidate(PAYMENT_MSG.INVOICE_NOT_FOUND);
    if (!existing || existing === incoming) return;
    throw errValidate(PAYMENT_MSG.EXTERNAL_BIND);
}

/**
 * Akumulasi status lunas tidak boleh melewati nilai yang disetujui.
 * Status selain lunas belum menambah kewajiban yang tercatat.
 */
export function assertPaidWithinApproved(
    alreadyPaid: number,
    incoming: number,
    approved: number,
    status: string,
): void {
    const next = String(status ?? '').trim();
    if (next !== 'paid') return;
    const paid = round2(parseMoney(alreadyPaid, PAYMENT_MSG.PAID_AMOUNT) + parseMoney(incoming, PAYMENT_MSG.PAID_AMOUNT));
    const cap = parseMoney(approved, PAYMENT_MSG.APPROVED_AMOUNT);
    if (paid - cap > MONEY_TOLERANCE) throw errValidate(PAYMENT_MSG.PAID_OVER);
}

/** Status tagihan berikutnya. Status tagihan tidak pernah menjadi status pembayaran. */
export function nextInvoiceStatus(current: string | null | undefined, event: string): string {
    const status = String(current ?? '').trim();
    if (status && !(INVOICE_STATUSES as readonly string[]).includes(status)) {
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    if (event === 'submit') {
        if (status === '' || status === 'draft' || status === 'revision_required') return 'submitted';
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    if (event === 'start_review') {
        if (status === 'submitted') return 'under_review';
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    if (event === 'approve') {
        if (status === 'submitted' || status === 'under_review') return 'approved';
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    if (event === 'revision') {
        if (status === 'submitted' || status === 'under_review') return 'revision_required';
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    if (event === 'reject') {
        if (status === 'submitted' || status === 'under_review') return 'rejected';
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    if (event === 'cancel') {
        if (status === 'draft' || status === 'submitted' || status === 'under_review' || status === 'revision_required') {
            return 'cancelled';
        }
        throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    }
    throw errValidate(PAYMENT_MSG.DECISION_UNKNOWN);
}

/** Status pembayaran berikutnya. Status yang sama dianggap pembaruan idempoten. */
export function nextPaymentStatus(current: string | null | undefined, incoming: string): string {
    const from = String(current ?? '').trim();
    const to = String(incoming ?? '').trim();
    if (!(PAYMENT_STATUSES as readonly string[]).includes(to)) throw errValidate(PAYMENT_MSG.PAYMENT_STATUS);
    if (from && !(PAYMENT_STATUSES as readonly string[]).includes(from)) {
        throw errValidate(PAYMENT_MSG.PAYMENT_STATUS);
    }
    if (from === to) return to;
    const allowed = PAYMENT_EDGES[from] ?? [];
    if (!allowed.includes(to)) throw errValidate(PAYMENT_MSG.PAYMENT_STATUS);
    return to;
}

/** Status termin berikutnya untuk aksi pengelola jadwal atau akibat tagihan. */
export function nextTermStatus(current: string | null | undefined, event: string): string {
    const status = String(current ?? 'scheduled').trim() || 'scheduled';
    if (!(TERM_STATUSES as readonly string[]).includes(status)) throw errValidate(PAYMENT_MSG.TERM_STATUS);
    if (event === 'eligible') {
        if (status === 'scheduled' || status === 'on_hold') return 'eligible';
        throw errValidate(PAYMENT_MSG.TERM_STATUS);
    }
    if (event === 'invoice') {
        if (status === 'scheduled' || status === 'eligible') return 'invoiced';
        if (status === 'invoiced' || status === 'partially_paid' || status === 'paid') return status;
        throw errValidate(PAYMENT_MSG.TERM_STATUS);
    }
    if (event === 'partial') {
        if (status === 'invoiced' || status === 'partially_paid') return 'partially_paid';
        throw errValidate(PAYMENT_MSG.TERM_STATUS);
    }
    if (event === 'settle') {
        if (status === 'invoiced' || status === 'partially_paid') return 'paid';
        throw errValidate(PAYMENT_MSG.TERM_STATUS);
    }
    if (event === 'hold') {
        if (status === 'paid') throw errValidate(PAYMENT_MSG.TERM_STATUS);
        return 'on_hold';
    }
    if (event === 'release') {
        if (status === 'on_hold') return 'scheduled';
        throw errValidate(PAYMENT_MSG.TERM_STATUS);
    }
    throw errValidate(PAYMENT_MSG.TERM_STATUS);
}

/**
 * Status termin setelah pembayaran.
 * Tertahan tetap tertahan selama belum ada uang yang tercatat lunas.
 */
export function deriveTermStatus(input: DeriveTermInput): string {
    const current = String(input.current ?? 'scheduled').trim() || 'scheduled';
    if (!(TERM_STATUSES as readonly string[]).includes(current)) throw errValidate(PAYMENT_MSG.TERM_STATUS);
    const approved = parseMoney(input.approvedAmount ?? 0, PAYMENT_MSG.APPROVED_AMOUNT);
    const paid = parseMoney(input.paidAmount ?? 0, PAYMENT_MSG.PAID_AMOUNT);
    if (paid > MONEY_TOLERANCE && approved > MONEY_TOLERANCE && paid + MONEY_TOLERANCE >= approved) return 'paid';
    if (paid > MONEY_TOLERANCE) return 'partially_paid';
    if (current === 'on_hold') return 'on_hold';
    if (input.hasActiveInvoice || current === 'invoiced' || current === 'partially_paid' || current === 'paid') {
        return 'invoiced';
    }
    if (current === 'eligible') return 'eligible';
    return 'scheduled';
}

/** Huruf kecil tanpa spasi untuk pembanding status. */
function normalizedStatus(value: string | null | undefined): string {
    return String(value ?? '').trim().toLowerCase();
}

/**
 * Apakah satu syarat sudah terpenuhi untuk persetujuan tagihan.
 * BAST dan progres hanya lolos bila bukti statusnya disetujui.
 */
export function requirementMet(row: RequirementCheckInput): boolean {
    const tipe = String(row.tipe ?? '').trim();
    if (!(REQUIREMENT_TYPES as readonly string[]).includes(tipe)) {
        throw errValidate(PAYMENT_MSG.REQUIREMENT_TYPE);
    }
    const stored = normalizedStatus(row.status);
    const evidence = normalizedStatus(row.evidence_status);
    if (tipe === 'manual') return REQUIREMENT_MET.has(stored);
    if (tipe === 'document') {
        return REQUIREMENT_MET.has(stored) || evidence === 'present' || REQUIREMENT_MET.has(evidence);
    }
    if (tipe === 'bast' || tipe === 'progress') return evidence === 'approved';
    return evidence === 'verified' || evidence === 'completed';
}

/** Teks indikator syarat untuk layar pembayaran. */
export function requirementIndicator(row: RequirementCheckInput): { met: boolean; label: string } {
    const met = requirementMet(row);
    const tipe = String(row.tipe ?? '').trim();
    if (tipe === 'bast') return { met, label: met ? 'BAST sudah disetujui' : 'BAST belum disetujui' };
    if (tipe === 'progress') return { met, label: met ? 'Progres sudah disetujui' : 'Progres belum disetujui' };
    if (tipe === 'milestone') return { met, label: met ? 'Milestone sudah selesai' : 'Milestone belum selesai' };
    if (tipe === 'document') return { met, label: met ? 'Dokumen tersedia' : 'Dokumen belum tersedia' };
    return { met, label: met ? 'Syarat manual terpenuhi' : 'Syarat manual belum terpenuhi' };
}

/**
 * Tolak persetujuan bila syarat belum terpenuhi.
 * Pengecualian hanya berlaku bila override aktif dan catatan terisi.
 */
export function assertInvoiceRequirementsMet(
    rows: readonly RequirementCheckInput[],
    options?: { override?: boolean; note?: string | null },
): ApprovalGate {
    const unmet: string[] = [];
    for (const row of rows) {
        if (requirementMet(row)) continue;
        const tipe = String(row.tipe ?? '').trim();
        const label = REQUIREMENT_GAP_LABEL[tipe] ?? tipe;
        if (!unmet.includes(label)) unmet.push(label);
    }
    if (!unmet.length) return { unmet, overridden: false };
    const override = options?.override === true;
    const note = String(options?.note ?? '').trim();
    if (override && note) return { unmet, overridden: true };
    if (override) throw errValidate(PAYMENT_MSG.OVERRIDE_NOTE);
    throw errValidate(`${PAYMENT_MSG.REQUIREMENT_UNMET} ${unmet.join(', ')}.`);
}

/**
 * Catatan syarat yang belum terpenuhi pada pengajuan.
 * Persetujuan memakai assertInvoiceRequirementsMet, bukan catatan ini.
 */
export function softRequirementGap(rows: readonly RequirementCheckInput[]): string {
    const missing: string[] = [];
    for (const row of rows) {
        const tipe = String(row.tipe ?? '').trim();
        if (!(REQUIREMENT_TYPES as readonly string[]).includes(tipe)) {
            throw errValidate(PAYMENT_MSG.REQUIREMENT_TYPE);
        }
        const status = String(row.status ?? '').trim().toLowerCase();
        if (REQUIREMENT_MET.has(status)) continue;
        if (!missing.includes(tipe)) missing.push(tipe);
    }
    if (!missing.length) return '';
    return `${PAYMENT_MSG.SOFT_PREFIX} ${missing.join(', ')}.`;
}

/** Whitelist urutan daftar termin. */
export function resolveTermSort(field: unknown, order: unknown): { column: string; order: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    const column = TERM_SORT[key] ?? 't.contract_payment_term_urutan';
    const dir = String(order ?? '').toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column, order: key && !TERM_SORT[key] ? 'asc' : dir };
}

/** Whitelist urutan daftar tagihan. */
export function resolveInvoiceSort(field: unknown, order: unknown): { column: string; order: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    if (!key) return { column: 'r.created_at', order: 'desc' };
    const column = INVOICE_SORT[key] ?? 'r.created_at';
    const dir = String(order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, order: dir };
}

/** Whitelist urutan daftar pembayaran. */
export function resolvePaymentSort(field: unknown, order: unknown): { column: string; order: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    if (!key) return { column: 'p.created_at', order: 'desc' };
    const column = PAYMENT_SORT[key] ?? 'p.created_at';
    const dir = String(order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, order: dir };
}

/** Filter status termin. Kosong berarti semua. */
export function resolveTermStatusFilter(raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (!(TERM_STATUSES as readonly string[]).includes(text)) throw errValidate(PAYMENT_MSG.TERM_STATUS);
    return text;
}

/** Filter status tagihan. Kosong berarti semua. */
export function resolveInvoiceStatusFilter(raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (!(INVOICE_STATUSES as readonly string[]).includes(text)) throw errValidate(PAYMENT_MSG.INVOICE_STATUS);
    return text;
}

/** Filter status pembayaran. Kosong berarti semua. */
export function resolvePaymentStatusFilter(raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (!(PAYMENT_STATUSES as readonly string[]).includes(text)) throw errValidate(PAYMENT_MSG.PAYMENT_STATUS);
    return text;
}

/** Jenis syarat yang diizinkan. */
export function resolveRequirementType(raw: unknown): string {
    const text = String(raw ?? '').trim();
    if (!(REQUIREMENT_TYPES as readonly string[]).includes(text)) throw errValidate(PAYMENT_MSG.REQUIREMENT_TYPE);
    return text;
}

/** Jenis termin yang diizinkan. */
export function resolveTermType(raw: unknown): string {
    return termType(raw == null || String(raw).trim() === '' ? 'term' : String(raw));
}
