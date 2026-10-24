import {
    assertCumulativeVerifiedAtMost100,
    assertMilestoneWeightsSum100,
    PROGRESS_MSG,
} from '../_shared/eprocContractProgressHelpers.js';

/** Isian milestone yang diperiksa sebelum disimpan. */
export type MilestoneFormValues = {
    judul?: unknown;
    bobot?: unknown;
};

/** Isian laporan progres. */
export type ReportFormValues = {
    periode?: unknown;
    klaim?: unknown;
    uraian?: unknown;
    verified_so_far?: unknown;
};

/** Isian keputusan verifikasi. */
export type VerifyFormValues = {
    decision?: unknown;
    approved_progress?: unknown;
    catatan?: unknown;
    klaim?: unknown;
};

/** Satu baris pada dialog susunan bobot. */
export type WeightRow = {
    weight?: unknown;
    active?: boolean;
};

/** Pesan dari galat validasi, tanpa kode teknis. */
function messageOf(err: unknown, fallback: string): string {
    const text = err instanceof Error ? err.message : '';
    const idx = text.indexOf(': ');
    return idx >= 0 ? text.slice(idx + 2) : fallback;
}

/** Validasi simpan satu milestone. Null bila lolos. */
export function validateMilestoneForSave(values: MilestoneFormValues): string | null {
    const judul = String(values.judul ?? '').trim();
    if (!judul) return PROGRESS_MSG.TITLE_REQUIRED;
    if (judul.length > 255) return PROGRESS_MSG.TITLE_LONG;
    const bobot = Number(values.bobot);
    if (!Number.isFinite(bobot) || bobot < 0 || bobot > 100) return PROGRESS_MSG.WEIGHT_RANGE;
    return null;
}

/** Validasi susunan bobot aktif harus 100%. */
export function validateWeightBatch(rows: readonly WeightRow[]): string | null {
    try {
        assertMilestoneWeightsSum100(rows.map((row) => ({ weight: row.weight as number, active: row.active })));
        return null;
    } catch (err) {
        return messageOf(err, 'Total bobot milestone yang aktif harus 100%.');
    }
}

/** Validasi pengajuan laporan, termasuk sisa kumulatif bila diketahui. */
export function validateReportForSave(values: ReportFormValues): string | null {
    const periode = String(values.periode ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(periode.slice(0, 10))) return PROGRESS_MSG.PERIOD_REQUIRED;
    const klaim = Number(values.klaim);
    if (!Number.isFinite(klaim) || klaim <= 0 || klaim > 100) return PROGRESS_MSG.CLAIM_RANGE;
    const uraian = String(values.uraian ?? '').trim();
    if (!uraian) return PROGRESS_MSG.NARRATIVE_REQUIRED;
    if (uraian.length > 4000) return PROGRESS_MSG.NOTE_LONG;
    if (values.verified_so_far != null && values.verified_so_far !== '') {
        try {
            assertCumulativeVerifiedAtMost100(Number(values.verified_so_far), klaim);
        } catch (err) {
            return messageOf(err, PROGRESS_MSG.CUMULATIVE);
        }
    }
    return null;
}

/** Validasi panel verifikasi pengawas. */
export function validateVerifyForSave(values: VerifyFormValues): string | null {
    const decision = String(values.decision ?? '').trim();
    if (!decision) return PROGRESS_MSG.DECISION_UNKNOWN;
    if ((decision === 'revision_required' || decision === 'rejected') && !String(values.catatan ?? '').trim()) {
        return PROGRESS_MSG.NOTE_REQUIRED;
    }
    if (decision === 'partial') {
        const approved = Number(values.approved_progress);
        const klaim = Number(values.klaim);
        if (!Number.isFinite(approved) || approved <= 0 || !Number.isFinite(klaim) || approved >= klaim) {
            return PROGRESS_MSG.PARTIAL_AMOUNT;
        }
    }
    if (decision === 'accepted' && values.approved_progress != null && values.approved_progress !== '') {
        const approved = Number(values.approved_progress);
        const klaim = Number(values.klaim);
        if (!Number.isFinite(approved) || approved <= 0 || (Number.isFinite(klaim) && approved > klaim)) {
            return PROGRESS_MSG.ACCEPTED_AMOUNT;
        }
    }
    return null;
}
