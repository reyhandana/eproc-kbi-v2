import { errValidate } from './fwUserFacingErrors.js';

/** Bobot milestone aktif harus 100% — aturan yang sama dengan header kontrak. */
export { assertMilestoneWeightsSum100 } from './eprocContractHelpers.js';
export type { MilestoneWeightInput } from './eprocContractHelpers.js';

/** Pesan validasi progres untuk pengguna. */
export const PROGRESS_MSG = {
    CUMULATIVE: 'Persentase kumulatif yang disahkan tidak boleh lebih dari 100%.',
    CUMULATIVE_INVALID: 'Persentase progres tidak valid.',
    REPORT_LOCKED: 'Laporan ini sedang ditinjau dan belum dapat diubah.',
    REPORT_NEW_VERSION: 'Laporan yang sudah disahkan atau ditolak diubah lewat versi baru.',
    REPORT_STATUS: 'Status laporan tidak memungkinkan aksi ini.',
    MILESTONE_DONE: 'Milestone yang sudah selesai tidak menerima laporan baru.',
    MILESTONE_WAITING: 'Masih ada laporan yang menunggu penyelesaian pada milestone ini.',
    MILESTONE_STATUS: 'Status milestone tidak memungkinkan aksi ini.',
    DECISION_UNKNOWN: 'Keputusan verifikasi tidak dikenal.',
    PARTIAL_AMOUNT: 'Penerimaan sebagian wajib mengisi progres yang disetujui, lebih kecil dari yang dilaporkan.',
    ACCEPTED_AMOUNT: 'Progres yang disahkan tidak boleh melebihi yang dilaporkan.',
    CLAIM_RANGE: 'Persentase laporan harus lebih dari 0 dan tidak lebih dari 100.',
    DEACTIVATE: 'Milestone yang sudah memiliki progres disahkan tidak dapat dinonaktifkan.',
    WEIGHT_RANGE: 'Bobot milestone harus antara 0 dan 100.',
    DATE_INVALID: 'Tanggal tidak valid.',
    DATE_ORDER: 'Tanggal selesai tidak boleh sebelum tanggal mulai.',
    NOT_FOUND: 'Data progres tidak ditemukan.',
    NOT_AVAILABLE: 'Data progres belum tersedia.',
    CONTRACT_NOT_FOUND: 'Kontrak tidak ditemukan.',
    OWN_ONLY: 'Anda hanya dapat melihat kontrak penyedia Anda.',
    PIC_ONLY: 'Anda hanya dapat melihat kontrak yang menjadi tanggung jawab Anda.',
    VENDOR_MUTATE: 'Penyedia tidak dapat mengatur milestone.',
    VERIFY_DENIED: 'Anda tidak dapat memverifikasi laporan progres.',
    SUBMIT_DENIED: 'Anda tidak dapat mengajukan laporan progres.',
    EDIT_DENIED: 'Anda tidak dapat mengatur milestone.',
    CONTRACT_ACTIVE: 'Laporan progres hanya dapat diajukan pada kontrak yang sedang berjalan.',
    VERIFY_ACTIVE: 'Verifikasi hanya dapat dilakukan pada kontrak yang sedang berjalan.',
    MILESTONE_PHASE: 'Milestone hanya dapat diatur pada kontrak yang masih draf atau berjalan.',
    MILESTONE_INACTIVE: 'Milestone ini tidak aktif.',
    TITLE_REQUIRED: 'Judul milestone wajib diisi.',
    TITLE_LONG: 'Judul milestone terlalu panjang.',
    NOTE_LONG: 'Uraian terlalu panjang.',
    URL_LONG: 'Tautan bukti terlalu panjang.',
    CLAIM_REQUIRED: 'Persentase laporan wajib diisi.',
    NARRATIVE_REQUIRED: 'Uraian laporan wajib diisi.',
    PERIOD_REQUIRED: 'Periode laporan wajib diisi.',
    CHECK_FAILED: 'Data progres tidak dapat disimpan.',
    WEIGHTS_REQUIRED: 'Susunan bobot milestone wajib diisi.',
    VENDOR_UNLINKED: 'Akun penyedia belum terhubung ke data vendor.',
    URUTAN: 'Urutan milestone tidak valid.',
    VOLUME: 'Volume laporan tidak valid.',
    ITEMS: 'Daftar milestone tidak valid.',
    TENANT: 'Organisasi pada akun Anda belum lengkap. Hubungi administrator.',
    NOTE_REQUIRED: 'Catatan wajib diisi bila laporan diminta diperbaiki atau ditolak.',
} as const;

/** Status milestone sesuai requirement §6.4. */
export const MILESTONE_STATUSES = [
    'not_started',
    'in_progress',
    'awaiting_verification',
    'revision_required',
    'verified',
    'completed',
] as const;

/** Status laporan progres sesuai requirement §6.4. */
export const REPORT_STATUSES = [
    'draft',
    'submitted',
    'under_review',
    'revision_required',
    'approved',
    'rejected',
] as const;

/** Keputusan verifikasi yang diizinkan basis data. */
export const VERIFY_DECISIONS = ['accepted', 'partial', 'revision_required', 'rejected'] as const;

/** Satu keputusan verifikasi. */
export type ProgressDecision = (typeof VERIFY_DECISIONS)[number];

/** Cara menulis laporan: buat, perbarui, atau versi baru. */
export type ReportWriteMode = 'create' | 'update' | 'new_version';

/** Satu baris untuk menghitung progres resmi. */
export type OfficialProgressInput = {
    status?: string | null;
    claimed?: number | string | null;
    verified?: number | string | null;
};

/** Toleransi setelah pembulatan dua desimal. */
const PERCENT_TOLERANCE = 0.001;

/** Kolom urutan milestone yang diizinkan. */
const MILESTONE_SORT: Record<string, string> = {
    urutan: 'm.contract_milestone_urutan',
    judul: 'm.contract_milestone_judul',
    bobot: 'm.contract_milestone_bobot',
    jatuh_tempo: 'm.contract_milestone_jatuh_tempo',
    status: 'm.contract_milestone_status',
};

/** Kolom urutan laporan yang diizinkan. */
const REPORT_SORT: Record<string, string> = {
    periode: 'r.progress_report_periode',
    status: 'r.progress_report_status',
    klaim: 'r.progress_report_klaim',
    nomor: 'r.progress_report_nomor',
    created_at: 'r.created_at',
};

/** Bulatkan persentase ke dua desimal. */
function round2(value: number): number {
    return Math.round(value * 100) / 100;
}

/** Angka persentase tidak negatif. */
function parseNonNegative(value: unknown): number {
    const parsed = typeof value === 'number' ? value : Number(String(value ?? '').trim());
    if (!Number.isFinite(parsed) || parsed < 0) {
        throw errValidate(PROGRESS_MSG.CUMULATIVE_INVALID);
    }
    return parsed;
}

/** Keputusan verifikasi yang dikenal, selain itu ditolak. */
function asDecision(event: string): ProgressDecision {
    if ((VERIFY_DECISIONS as readonly string[]).includes(event)) {
        return event as ProgressDecision;
    }
    throw errValidate(PROGRESS_MSG.DECISION_UNKNOWN);
}

/**
 * Menolak penambahan progres bila jumlah yang sudah disahkan dan yang baru melewati 100%.
 * Angka dibulatkan dua desimal sebelum dibandingkan.
 */
export function assertCumulativeVerifiedAtMost100(currentVerified: number, incoming: number): void {
    const current = round2(parseNonNegative(currentVerified));
    const add = round2(parseNonNegative(incoming));
    if (current + add > 100 + PERCENT_TOLERANCE) {
        throw errValidate(PROGRESS_MSG.CUMULATIVE);
    }
}

/**
 * Progres resmi = jumlah progres terverifikasi pada laporan berstatus disahkan.
 * Klaim yang belum disahkan tidak dihitung.
 */
export function officialProgressPercent(rows: readonly OfficialProgressInput[]): number {
    let sum = 0;
    for (const row of rows) {
        if (String(row.status ?? '') !== 'approved') continue;
        if (row.verified == null || row.verified === '') continue;
        sum += round2(parseNonNegative(row.verified));
    }
    return round2(sum);
}

/**
 * Menentukan apakah laporan yang ada diperbarui atau diganti versi baru.
 * Laporan yang sedang ditinjau tidak boleh diubah.
 */
export function reportWriteMode(status: string | null | undefined): ReportWriteMode {
    const raw = String(status ?? '').trim();
    if (!raw) return 'create';
    if (raw === 'draft' || raw === 'revision_required') return 'update';
    if (raw === 'approved' || raw === 'rejected') return 'new_version';
    if (raw === 'submitted' || raw === 'under_review') {
        throw errValidate(PROGRESS_MSG.REPORT_LOCKED);
    }
    throw errValidate(PROGRESS_MSG.REPORT_STATUS);
}

/**
 * Status laporan berikutnya untuk ajukan atau putusan verifikasi.
 * Sunting laporan yang sudah diputuskan harus lewat versi baru.
 */
export function nextReportStatus(current: string | null | undefined, event: string): string {
    const status = String(current ?? '').trim();
    if (event === 'submit') {
        if (status === '' || status === 'draft' || status === 'revision_required') return 'submitted';
        if (status === 'approved' || status === 'rejected') {
            throw errValidate(PROGRESS_MSG.REPORT_NEW_VERSION);
        }
        throw errValidate(PROGRESS_MSG.REPORT_LOCKED);
    }
    const decision = asDecision(event);
    if (status !== 'submitted' && status !== 'under_review') {
        throw errValidate(PROGRESS_MSG.REPORT_STATUS);
    }
    if (decision === 'accepted' || decision === 'partial') return 'approved';
    if (decision === 'revision_required') return 'revision_required';
    return 'rejected';
}

/**
 * Status milestone berikutnya.
 * `cumulativeVerified` adalah kumulatif resmi setelah keputusan ini diterapkan.
 */
export function nextMilestoneStatus(
    current: string | null | undefined,
    event: string,
    cumulativeVerified: number,
): string {
    const status = String(current ?? 'not_started').trim() || 'not_started';
    if (!(MILESTONE_STATUSES as readonly string[]).includes(status)) {
        throw errValidate(PROGRESS_MSG.MILESTONE_STATUS);
    }
    if (event === 'submit') {
        if (status === 'completed') throw errValidate(PROGRESS_MSG.MILESTONE_DONE);
        if (status === 'awaiting_verification') throw errValidate(PROGRESS_MSG.MILESTONE_WAITING);
        return 'awaiting_verification';
    }
    const decision = asDecision(event);
    if (status !== 'awaiting_verification') {
        throw errValidate(PROGRESS_MSG.MILESTONE_STATUS);
    }
    const cumulative = round2(parseNonNegative(cumulativeVerified));
    const done = cumulative + PERCENT_TOLERANCE >= 100;
    if (decision === 'accepted') return done ? 'completed' : 'verified';
    if (decision === 'partial') return done ? 'completed' : 'in_progress';
    if (decision === 'revision_required') return 'revision_required';
    return cumulative > PERCENT_TOLERANCE ? 'verified' : 'in_progress';
}

/**
 * Besaran progres yang masuk ke angka resmi untuk satu keputusan.
 * Revisi dan tolak tidak menambah kumulatif.
 */
export function resolveApprovedIncrement(
    decision: string,
    claimed: number,
    approved: number | null,
): number {
    const kind = asDecision(decision);
    if (kind === 'rejected' || kind === 'revision_required') return 0;
    const claim = round2(parseNonNegative(claimed));
    if (claim <= 0 || claim > 100 + PERCENT_TOLERANCE) {
        throw errValidate(PROGRESS_MSG.CLAIM_RANGE);
    }
    if (kind === 'accepted') {
        const amount = approved == null ? claim : round2(parseNonNegative(approved));
        if (amount <= 0 || amount - claim > PERCENT_TOLERANCE) {
            throw errValidate(PROGRESS_MSG.ACCEPTED_AMOUNT);
        }
        return amount;
    }
    if (approved == null) throw errValidate(PROGRESS_MSG.PARTIAL_AMOUNT);
    const partial = round2(parseNonNegative(approved));
    if (partial <= 0 || partial >= claim - PERCENT_TOLERANCE) {
        throw errValidate(PROGRESS_MSG.PARTIAL_AMOUNT);
    }
    return partial;
}

/** Milestone dengan progres resmi atau status selesai tidak boleh dinonaktifkan. */
export function assertCanDeactivateMilestone(verifiedPercent: number, status: string): void {
    const verified = round2(parseNonNegative(verifiedPercent));
    const raw = String(status ?? '').trim();
    if (verified > PERCENT_TOLERANCE || raw === 'completed' || raw === 'verified') {
        throw errValidate(PROGRESS_MSG.DEACTIVATE);
    }
}

/** Whitelist urutan daftar milestone. Kunci asing kembali ke urutan bawaan. */
export function resolveMilestoneSort(field: unknown, order: unknown): { column: string; order: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    const column = MILESTONE_SORT[key] ?? 'm.contract_milestone_urutan';
    const dir = String(order ?? '').toLowerCase() === 'desc' ? 'desc' : 'asc';
    return { column, order: key && !MILESTONE_SORT[key] ? 'asc' : dir };
}

/** Whitelist urutan daftar laporan. Bawaan tanggal buat menurun bila kunci kosong. */
export function resolveReportSort(field: unknown, order: unknown): { column: string; order: 'asc' | 'desc' } {
    const key = String(field ?? '').trim();
    if (!key) return { column: 'r.created_at', order: 'desc' };
    const column = REPORT_SORT[key] ?? 'r.created_at';
    const dir = String(order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, order: dir };
}

/** Filter status milestone: kosong berarti semua; nilai asing ditolak. */
export function resolveMilestoneStatusFilter(raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (!(MILESTONE_STATUSES as readonly string[]).includes(text)) {
        throw errValidate(PROGRESS_MSG.MILESTONE_STATUS);
    }
    return text;
}

/** Filter status laporan: kosong berarti semua; nilai asing ditolak. */
export function resolveReportStatusFilter(raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (!text) return null;
    if (!(REPORT_STATUSES as readonly string[]).includes(text)) {
        throw errValidate(PROGRESS_MSG.REPORT_STATUS);
    }
    return text;
}
