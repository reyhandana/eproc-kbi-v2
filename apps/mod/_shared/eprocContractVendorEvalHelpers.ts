import { errValidate } from './fwUserFacingErrors.js';

/** Pesan validasi penilaian kinerja untuk pengguna. */
export const EVAL_MSG = {
    NOT_AVAILABLE: 'Penilaian kinerja belum tersedia.',
    NOT_FOUND: 'Penilaian tidak ditemukan.',
    CONTRACT_NOT_FOUND: 'Kontrak tidak ditemukan.',
    CONTRACT_PHASE: 'Penilaian hanya untuk kontrak yang sedang atau sudah berjalan.',
    VENDOR_MISSING: 'Kontrak belum memiliki penyedia.',
    TENANT: 'Sesi organisasi tidak lengkap. Masuk ulang, lalu coba lagi.',
    EDIT_DENIED: 'Anda tidak dapat mengubah penilaian ini.',
    APPROVE_DENIED: 'Anda tidak dapat mengesahkan penilaian ini.',
    PIC_ONLY: 'Anda hanya dapat melihat kontrak yang menjadi tanggung jawab Anda.',
    WEIGHT: 'Bobot indikator tidak valid.',
    WEIGHT_SUM: 'Bobot indikator aktif harus berjumlah 100 persen.',
    SCORE: 'Nilai indikator tidak valid.',
    SCORE_MISSING: 'Setiap indikator wajib diisi.',
    SCORES: 'Indikator penilaian belum tersedia.',
    CRITERION: 'Indikator tidak dikenali.',
    SCALE: 'Skala nilai tidak dikenal.',
    JENIS: 'Jenis penilaian tidak dikenal.',
    PERIOD: 'Periode penilaian tidak lengkap.',
    DATE: 'Tanggal tidak valid.',
    RANGE: 'Akhir periode tidak boleh lebih awal dari awal periode.',
    STATUS_STEP: 'Status penilaian tidak memungkinkan aksi ini.',
    LOCKED: 'Penilaian yang sudah diajukan tidak dapat diubah. Penilaian final hanya dapat direvisi bila ada alasan.',
    REVISION_REASON: 'Revisi penilaian final wajib menyertakan alasan.',
    REVISION_STATUS: 'Hanya penilaian final yang dapat direvisi.',
    REASON_LONG: 'Alasan terlalu panjang.',
    NOTE_LONG: 'Catatan terlalu panjang.',
    PASSING: 'Ambang kelulusan tidak valid.',
    ID: 'Data yang dipilih tidak valid.',
} as const;

/** Penilaian tidak pernah menonaktifkan penyedia, berapa pun nilainya. */
export const EVAL_BLOCKS_VENDOR = false;

/** Indikator bawaan. Jumlah bobot 100. */
export const DEFAULT_CRITERIA = [
    { kode: 'kualitas', nama: 'Kualitas hasil pekerjaan', bobot: 35, urutan: 1 },
    { kode: 'waktu', nama: 'Ketepatan waktu', bobot: 25, urutan: 2 },
    { kode: 'kepatuhan', nama: 'Kepatuhan kontrak', bobot: 20, urutan: 3 },
    { kode: 'komunikasi', nama: 'Komunikasi dan respons', bobot: 10, urutan: 4 },
    { kode: 'purnajual', nama: 'Layanan purnajual', bobot: 10, urutan: 5 },
] as const;

/** Status tersimpan. */
export const REVIEW_STATUSES = ['draft', 'submitted', 'under_review', 'approved', 'finalized'] as const;

/** Jenis penilaian. */
export const REVIEW_KINDS = ['milestone', 'periodic', 'final'] as const;

/** Skala isian. Total selalu dinormalisasi ke 0–100. */
export const SCORE_SCALES = ['0-100', '1-5'] as const;

/** Toleransi jumlah bobot terhadap 100. */
const WEIGHT_TOLERANCE = 0.001;

/** Tanggal kalender. */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** UUID baris. */
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Kolom urutan daftar yang diizinkan. */
const SORT_COLUMNS: Record<string, string> = {
    total: 'r.total_score',
    status: 'r.review_status',
    periode: 'r.review_periode_mulai',
    jenis: 'r.review_jenis',
    created_at: 'r.created_at',
};

/** Satu baris skor beserta bobotnya. */
export type ScoreLine = {
    weight: number;
    score: number;
};

/** Skala isian indikator. */
export type ScoreScale = (typeof SCORE_SCALES)[number];

/** Jenis penilaian. */
export type ReviewKind = (typeof REVIEW_KINDS)[number];

/** Jejak revisi penilaian yang sudah final. */
export type RevisionEntry = {
    at: string;
    by: string;
    reason: string;
    previous_total: number | null;
    previous_status: string;
};

/** Meta penilaian yang sudah dinormalisasi. */
export type ReviewMeta = {
    id: string | null;
    contractId: string;
    jenis: ReviewKind;
    periodeMulai: string | null;
    periodeSelesai: string | null;
    scale: ScoreScale;
    nilaiLulus: number;
    catatan: string | null;
    bukti: string | null;
    reviewerId: string | null;
};

/** Isian nilai satu indikator. */
export type ScoreInput = {
    criterionId: string;
    score: number;
    comment: string | null;
};

/** Rekap lintas kontrak. Tidak memuat perintah blokir. */
export type VendorScoreSummary = {
    count: number;
    average: number | null;
    finalizedCount: number;
    belowPassing: number;
    blocksVendor: false;
};

/** UUID wajib. */
function requireUuid(value: unknown, message: string): string {
    const text = String(value ?? '').trim();
    if (!UUID_RE.test(text)) throw errValidate(message);
    return text;
}

/** UUID opsional. */
function optionalUuid(value: unknown, message: string): string | null {
    if (value == null || String(value).trim() === '') return null;
    return requireUuid(value, message);
}

/** Tanggal ISO atau null. */
function optionalDate(value: unknown): string | null {
    if (value == null || String(value).trim() === '') return null;
    const day = String(value).trim().slice(0, 10);
    if (!ISO_DATE_RE.test(day) || Number.isNaN(Date.parse(`${day}T00:00:00Z`))) throw errValidate(EVAL_MSG.DATE);
    return day;
}

/** Teks opsional dengan batas panjang. */
function optionalText(value: unknown, max: number, tooLong: string): string | null {
    const text = String(value ?? '').trim();
    if (!text) return null;
    if (text.length > max) throw errValidate(tooLong);
    return text;
}

/** Skala isian. */
export function parseScoreScale(value: unknown): ScoreScale {
    const scale = String(value ?? '0-100').trim();
    if (scale === '0-100' || scale === '1-5') return scale;
    throw errValidate(EVAL_MSG.SCALE);
}

/** Nilai satu indikator sesuai skala. */
function assertScoreInScale(score: number, scale: ScoreScale): void {
    if (!Number.isFinite(score)) throw errValidate(EVAL_MSG.SCORE);
    if (scale === '1-5') {
        if (score < 1 || score > 5) throw errValidate(EVAL_MSG.SCORE);
        return;
    }
    if (score < 0 || score > 100) throw errValidate(EVAL_MSG.SCORE);
}

/** Nilai indikator pada skala 0–100. */
function normalizeScore(score: number, scale: ScoreScale): number {
    assertScoreInScale(score, scale);
    return scale === '1-5' ? (score / 5) * 100 : score;
}

/**
 * Total = jumlah (nilai ternormalisasi × bobot).
 * Bobot aktif wajib 100. Skala 1–5 diubah ke 0–100 sebelum dikali.
 */
export function weightedTotal(lines: readonly ScoreLine[], scale: ScoreScale = '0-100'): number {
    if (!lines.length) throw errValidate(EVAL_MSG.SCORES);
    let points = 0;
    let weightSum = 0;
    for (const line of lines) {
        const weight = Number(line.weight);
        if (!Number.isFinite(weight) || weight <= 0 || weight > 100) throw errValidate(EVAL_MSG.WEIGHT);
        const normalized = normalizeScore(Number(line.score), scale);
        weightSum += weight;
        points += normalized * weight;
    }
    if (Math.abs(weightSum - 100) > WEIGHT_TOLERANCE) throw errValidate(EVAL_MSG.WEIGHT_SUM);
    return Math.round(points) / 100;
}

/** Pratinjau total; null bila isian belum lengkap. */
export function previewWeightedTotal(lines: readonly ScoreLine[], scale: ScoreScale = '0-100'): number | null {
    try {
        return weightedTotal(lines, scale);
    } catch {
        return null;
    }
}

/** Langkah status berikutnya. */
export function nextReviewStatus(
    current: string,
    step: 'submit' | 'approve' | 'finalize',
    mode: 'tinjau' | 'setujui' = 'setujui',
): string {
    if (step === 'submit' && current === 'draft') return 'submitted';
    if (step === 'approve' && mode === 'tinjau' && current === 'submitted') return 'under_review';
    if (step === 'approve' && mode === 'setujui' && (current === 'submitted' || current === 'under_review')) return 'approved';
    if (step === 'finalize' && current === 'approved') return 'finalized';
    throw errValidate(EVAL_MSG.STATUS_STEP);
}

/** Draf boleh diubah. Final hanya bila ada alasan, lalu kembali ke draf. */
export function assertCanEditScores(status: string, revisionReason: unknown): 'update' | 'revise' {
    if (status === 'draft') return 'update';
    if (status === 'finalized') {
        if (!String(revisionReason ?? '').trim()) throw errValidate(EVAL_MSG.REVISION_REASON);
        return 'revise';
    }
    throw errValidate(EVAL_MSG.LOCKED);
}

/** Histori revisi ditambah, status kembali ke draf. Skor lama disimpan di jejak. */
export function planRevision(input: {
    status: string;
    total: number | null;
    reason: unknown;
    history: readonly RevisionEntry[];
    at: string;
    by: string;
}): { status: 'draft'; revisionReason: string; history: RevisionEntry[] } {
    if (input.status !== 'finalized') throw errValidate(EVAL_MSG.REVISION_STATUS);
    const reason = String(input.reason ?? '').trim();
    if (!reason) throw errValidate(EVAL_MSG.REVISION_REASON);
    if (reason.length > 1000) throw errValidate(EVAL_MSG.REASON_LONG);
    return {
        status: 'draft',
        revisionReason: reason,
        history: [
            ...input.history,
            {
                at: input.at,
                by: input.by,
                reason,
                previous_total: input.total,
                previous_status: input.status,
            },
        ],
    };
}

/** Rata-rata final. Nilai di bawah ambang tidak menghasilkan blokir penyedia. */
export function summarizeVendor(
    rows: readonly { total: number | null; nilaiLulus: number; status: string }[],
): VendorScoreSummary {
    const finalized = rows.filter((row) => row.status === 'finalized' && row.total != null && Number.isFinite(Number(row.total)));
    const sum = finalized.reduce((acc, row) => acc + Number(row.total), 0);
    const belowPassing = finalized.filter((row) => Number(row.total) < Number(row.nilaiLulus)).length;
    return {
        count: rows.length,
        average: finalized.length ? Math.round((sum / finalized.length) * 100) / 100 : null,
        finalizedCount: finalized.length,
        belowPassing,
        blocksVendor: EVAL_BLOCKS_VENDOR,
    };
}

/** Meta form penilaian. */
export function parseReviewMeta(params: Record<string, unknown>): ReviewMeta {
    const jenis = String(params.review_jenis ?? params.jenis ?? '').trim();
    if (!(REVIEW_KINDS as readonly string[]).includes(jenis)) throw errValidate(EVAL_MSG.JENIS);
    const periodeMulai = optionalDate(params.review_periode_mulai ?? params.periode_mulai);
    const periodeSelesai = optionalDate(params.review_periode_selesai ?? params.periode_selesai);
    if ((periodeMulai == null) !== (periodeSelesai == null)) throw errValidate(EVAL_MSG.PERIOD);
    if (periodeMulai && periodeSelesai && periodeSelesai < periodeMulai) throw errValidate(EVAL_MSG.RANGE);
    const passingRaw = params.nilai_lulus == null || String(params.nilai_lulus).trim() === '' ? 70 : Number(params.nilai_lulus);
    if (!Number.isFinite(passingRaw) || passingRaw < 0 || passingRaw > 100) throw errValidate(EVAL_MSG.PASSING);
    return {
        id: optionalUuid(params.vendor_performance_review_id ?? params.review_id, EVAL_MSG.ID),
        contractId: requireUuid(params.contract_id, EVAL_MSG.CONTRACT_NOT_FOUND),
        jenis: jenis as ReviewKind,
        periodeMulai,
        periodeSelesai,
        scale: parseScoreScale(params.score_scale),
        nilaiLulus: Math.round(passingRaw * 100) / 100,
        catatan: optionalText(params.review_catatan ?? params.catatan, 2000, EVAL_MSG.NOTE_LONG),
        bukti: optionalText(params.review_bukti ?? params.bukti, 2000, EVAL_MSG.NOTE_LONG),
        reviewerId: optionalUuid(params.reviewer_id, EVAL_MSG.ID),
    };
}

/** Daftar nilai indikator dari payload. Bobot tidak diambil dari klien. */
export function parseScoreInputs(value: unknown, scale: ScoreScale): ScoreInput[] {
    if (!Array.isArray(value) || value.length === 0) throw errValidate(EVAL_MSG.SCORES);
    return value.map((row) => {
        const item = row && typeof row === 'object' ? row as Record<string, unknown> : {};
        const score = Number(item.nilai ?? item.score);
        assertScoreInScale(score, scale);
        return {
            criterionId: requireUuid(item.criterion_id ?? item.vendor_performance_criterion_id, EVAL_MSG.CRITERION),
            score,
            comment: optionalText(item.catatan ?? item.comment, 1000, EVAL_MSG.NOTE_LONG),
        };
    });
}

/** Alasan revisi bila dikirim. Kosong berarti bukan revisi. */
export function parseRevisionReason(value: unknown): string | null {
    const text = String(value ?? '').trim();
    if (!text) return null;
    if (text.length > 1000) throw errValidate(EVAL_MSG.REASON_LONG);
    return text;
}

/** Urutan daftar dari whitelist. */
export function resolveEvalSort(field: unknown, order: unknown): { column: string; dir: 'asc' | 'desc' } {
    const column = SORT_COLUMNS[String(field ?? '').trim()] ?? 'r.created_at';
    const dir = String(order ?? '').trim().toLowerCase() === 'asc' ? 'asc' : 'desc';
    return { column, dir };
}

/** Jejak revisi dari kolom JSON. */
export function parseRevisionHistory(value: unknown): RevisionEntry[] {
    const source = typeof value === 'string' ? safeJson(value) : value;
    if (!Array.isArray(source)) return [];
    return source.flatMap((row) => {
        if (!row || typeof row !== 'object') return [];
        const item = row as Record<string, unknown>;
        const reason = String(item.reason ?? '').trim();
        if (!reason) return [];
        const total = item.previous_total == null ? null : Number(item.previous_total);
        return [{
            at: String(item.at ?? ''),
            by: String(item.by ?? ''),
            reason,
            previous_total: total != null && Number.isFinite(total) ? total : null,
            previous_status: String(item.previous_status ?? ''),
        }];
    });
}

/** JSON longgar; gagal menjadi null. */
function safeJson(value: string): unknown {
    try {
        return JSON.parse(value);
    } catch {
        return null;
    }
}
