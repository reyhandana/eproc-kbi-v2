import {
    parseReviewMeta,
    parseScoreInputs,
    previewWeightedTotal,
    type ScoreScale,
} from '../_shared/eprocContractVendorEvalHelpers.js';

/** Mode simpan: draf tetap di form, lanjutkan menutup tab. */
export type EvalSaveMode = 'draft' | 'lanjut';

/** Satu indikator pada form skor. */
export type ScoreFormLine = {
    criterion_id?: unknown;
    nama?: unknown;
    bobot?: unknown;
    nilai?: unknown;
    catatan?: unknown;
};

/** Isian penilaian sebelum disimpan. */
export type EvalFormValues = {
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

/** Ringkasan kelengkapan satu bagian. */
export type EvalSectionStatus = {
    key: string;
    title: string;
    filled: number;
    total: number;
    complete: boolean;
    missing: string[];
};

/** Bobot isian pada persen kelengkapan. Sisa 10 dicadangkan bila bukti berkas ditambahkan nanti. */
export const EVAL_FORM_FIELDS_WEIGHT = 90;

/** Bagian identitas yang selalu dihitung. */
const IDENTITY_FIELDS: { key: 'review_jenis' | 'score_scale' | 'nilai_lulus'; label: string }[] = [
    { key: 'review_jenis', label: 'Jenis' },
    { key: 'score_scale', label: 'Skala' },
    { key: 'nilai_lulus', label: 'Ambang lulus' },
];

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

/** Teks dianggap terisi. */
function textFilled(value: unknown): boolean {
    return String(value ?? '').trim() !== '';
}

/** Angka dianggap terisi, termasuk nol pada skala 0–100. */
function numberFilled(value: unknown): boolean {
    if (value === null || value === undefined || value === '') return false;
    return Number.isFinite(Number(value));
}

/** Total pratinjau; null bila indikator belum lengkap. */
export function previewReviewTotal(values: EvalFormValues): number | null {
    const scale = (values.score_scale === '1-5' ? '1-5' : '0-100') as ScoreScale;
    const lines = (values.scores ?? []).map((row) => ({
        weight: Number(row.bobot),
        score: Number(row.nilai),
    }));
    return previewWeightedTotal(lines, scale);
}

/** Kelengkapan identitas, skor, dan alasan revisi bila status masih final. */
export function evaluateForm(values: EvalFormValues): {
    sections: EvalSectionStatus[];
    filled: number;
    total: number;
    percent: number;
} {
    const identityMissing = IDENTITY_FIELDS.filter((field) => {
        if (field.key === 'nilai_lulus') return !numberFilled(values.nilai_lulus);
        return !textFilled(values[field.key]);
    }).map((field) => field.label);
    const scores = values.scores ?? [];
    const scoreMissing = scores
        .filter((row) => !numberFilled(row.nilai))
        .map((row) => String(row.nama || 'Indikator').trim() || 'Indikator');
    const sections: EvalSectionStatus[] = [
        {
            key: 'identitas',
            title: 'Identitas penilaian',
            filled: IDENTITY_FIELDS.length - identityMissing.length,
            total: IDENTITY_FIELDS.length,
            complete: identityMissing.length === 0,
            missing: identityMissing,
        },
        {
            key: 'skor',
            title: 'Skor indikator',
            filled: scores.length - scoreMissing.length,
            total: scores.length,
            complete: scores.length > 0 && scoreMissing.length === 0,
            missing: scoreMissing,
        },
    ];
    if (values.status === 'finalized') {
        const reasonOk = textFilled(values.revision_reason);
        sections.push({
            key: 'revisi',
            title: 'Alasan revisi',
            filled: reasonOk ? 1 : 0,
            total: 1,
            complete: reasonOk,
            missing: reasonOk ? [] : ['Alasan'],
        });
    }
    const filled = sections.reduce((sum, section) => sum + section.filled, 0);
    const total = sections.reduce((sum, section) => sum + section.total, 0);
    const percent = total === 0 ? 0 : Math.min(EVAL_FORM_FIELDS_WEIGHT, Math.round((filled / total) * EVAL_FORM_FIELDS_WEIGHT));
    return { sections, filled, total, percent };
}

/**
 * Validasi simpan. Draf dan lanjutkan sama-sama menolak skor kosong:
 * total berbobot tidak dapat disimpan sebagian.
 */
export function validateForSave(values: EvalFormValues, mode: EvalSaveMode = 'lanjut'): string | null {
    if (mode !== 'draft' && mode !== 'lanjut') return 'Mode simpan tidak dikenal.';
    if (!String(values.contract_id ?? '').trim()) return 'Buka penilaian dari detail kontrak.';
    if (values.status === 'finalized' && !textFilled(values.revision_reason)) {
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
        if (previewWeightedTotal(lines, meta.scale) == null) return 'Setiap indikator wajib diisi dan bobot harus 100 persen.';
        return null;
    } catch (error) {
        return messageOf(error);
    }
}
