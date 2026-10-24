import {
    parseReviewMeta,
    parseScoreInputs,
    previewWeightedTotal,
    type ScoreScale,
} from '../_shared/eprocContractVendorEvalHelpers.js';

/** Satu indikator pada form. */
export type ScoreFormLine = {
    criterion_id?: unknown;
    bobot?: unknown;
    nilai?: unknown;
    catatan?: unknown;
};

/** Isian penilaian sebelum disimpan. */
export type ReviewFormValues = {
    contract_id?: unknown;
    review_jenis?: unknown;
    periode_mulai?: unknown;
    periode_selesai?: unknown;
    score_scale?: unknown;
    nilai_lulus?: unknown;
    catatan?: unknown;
    bukti?: unknown;
    revision_reason?: unknown;
    status?: unknown;
    scores?: ScoreFormLine[];
};

/** Tanggal form (Date atau string) menjadi YYYY-MM-DD. */
function toIso(value: unknown): string {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${value.getFullYear()}-${month}-${day}`;
    }
    return String(value ?? '').trim().slice(0, 10);
}

/** Pesan pengguna tanpa kode error. */
function messageOf(error: unknown): string {
    const text = error instanceof Error ? error.message : String(error);
    return text.replace(/^ERR_[A-Z0-9_]+:\s*/, '');
}

/** Total pratinjau; null bila indikator belum lengkap. */
export function previewReviewTotal(values: ReviewFormValues): number | null {
    const scale = (values.score_scale === '1-5' ? '1-5' : '0-100') as ScoreScale;
    const lines = (values.scores ?? []).map((row) => ({
        weight: Number(row.bobot),
        score: Number(row.nilai),
    }));
    return previewWeightedTotal(lines, scale);
}

/** Validasi simpan draf atau revisi final. */
export function validateReviewForSave(values: ReviewFormValues): string | null {
    if (!String(values.contract_id ?? '').trim()) return 'Buka penilaian dari detail kontrak.';
    if (values.status === 'finalized' && !String(values.revision_reason ?? '').trim()) {
        return 'Revisi penilaian final wajib menyertakan alasan.';
    }
    try {
        const meta = parseReviewMeta({
            contract_id: values.contract_id,
            review_jenis: values.review_jenis,
            periode_mulai: toIso(values.periode_mulai),
            periode_selesai: toIso(values.periode_selesai),
            score_scale: values.score_scale,
            nilai_lulus: values.nilai_lulus,
            catatan: values.catatan,
            bukti: values.bukti,
            revision_reason: values.revision_reason,
        });
        const inputs = parseScoreInputs(values.scores ?? [], meta.scale);
        const lines = inputs.map((input, index) => ({
            weight: Number(values.scores?.[index]?.bobot),
            score: input.score,
        }));
        previewWeightedTotal(lines, meta.scale);
        if (previewWeightedTotal(lines, meta.scale) == null) return 'Setiap indikator wajib diisi dan bobot harus 100 persen.';
        return null;
    } catch (error) {
        return messageOf(error);
    }
}
