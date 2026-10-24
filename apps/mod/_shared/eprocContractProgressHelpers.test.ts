import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertCanDeactivateMilestone,
    assertCumulativeVerifiedAtMost100,
    assertMilestoneWeightsSum100,
    nextMilestoneStatus,
    nextReportStatus,
    officialProgressPercent,
    reportWriteMode,
    resolveApprovedIncrement,
} from './eprocContractProgressHelpers.js';

describe('assertMilestoneWeightsSum100', () => {
    it('menerima bobot milestone aktif yang berjumlah 100', () => {
        assert.doesNotThrow(() => assertMilestoneWeightsSum100([{ weight: 40 }, { weight: 60 }]));
    });

    it('menolak jumlah bukan 100', () => {
        assert.throws(
            () => assertMilestoneWeightsSum100([{ weight: 90 }, { weight: 20 }]),
            /ERR_VALIDATE_422:.*100/,
        );
    });
});

describe('assertCumulativeVerifiedAtMost100', () => {
    it('menerima kumulatif yang tidak melampaui 100', () => {
        assert.doesNotThrow(() => assertCumulativeVerifiedAtMost100(40, 50));
        assert.doesNotThrow(() => assertCumulativeVerifiedAtMost100(100, 0));
        assert.doesNotThrow(() => assertCumulativeVerifiedAtMost100(99.99, 0.01));
    });

    it('menolak kumulatif di atas 100', () => {
        assert.throws(
            () => assertCumulativeVerifiedAtMost100(90, 20),
            /ERR_VALIDATE_422:.*100/,
        );
    });

    it('menolak angka yang bukan persentase', () => {
        assert.throws(() => assertCumulativeVerifiedAtMost100(-1, 10), /ERR_VALIDATE_422/);
        assert.throws(() => assertCumulativeVerifiedAtMost100(10, Number.NaN), /ERR_VALIDATE_422/);
    });
});

describe('officialProgressPercent', () => {
    it('hanya menjumlahkan progres laporan yang sudah disahkan', () => {
        assert.equal(officialProgressPercent([
            { status: 'draft', claimed: 80 },
            { status: 'submitted', claimed: 40, verified: 40 },
            { status: 'rejected', verified: 10 },
        ]), 0);
        assert.equal(officialProgressPercent([
            { status: 'approved', claimed: 80, verified: 30 },
            { status: 'approved', claimed: 25, verified: 20 },
            { status: 'revision_required', claimed: 15, verified: 15 },
        ]), 50);
    });
});

describe('reportWriteMode', () => {
    it('memperbarui draf dan revisi, serta mewajibkan versi baru setelah putusan akhir', () => {
        assert.equal(reportWriteMode(null), 'create');
        assert.equal(reportWriteMode('draft'), 'update');
        assert.equal(reportWriteMode('revision_required'), 'update');
        assert.equal(reportWriteMode('approved'), 'new_version');
        assert.equal(reportWriteMode('rejected'), 'new_version');
    });

    it('mengunci laporan yang sedang ditinjau', () => {
        assert.throws(() => reportWriteMode('submitted'), /ERR_VALIDATE_422/);
        assert.throws(() => reportWriteMode('under_review'), /ERR_VALIDATE_422/);
    });
});

describe('nextReportStatus', () => {
    it('mengajukan draf atau revisi menjadi menunggu verifikasi', () => {
        assert.equal(nextReportStatus('draft', 'submit'), 'submitted');
        assert.equal(nextReportStatus('revision_required', 'submit'), 'submitted');
        assert.equal(nextReportStatus('', 'submit'), 'submitted');
    });

    it('menolak sunting langsung pada laporan yang sudah diputuskan', () => {
        assert.throws(() => nextReportStatus('approved', 'submit'), /versi baru/);
        assert.throws(() => nextReportStatus('rejected', 'submit'), /versi baru/);
        assert.throws(() => nextReportStatus('submitted', 'submit'), /ERR_VALIDATE_422/);
    });

    it('memetakan keputusan verifikasi ke status laporan', () => {
        assert.equal(nextReportStatus('submitted', 'accepted'), 'approved');
        assert.equal(nextReportStatus('under_review', 'partial'), 'approved');
        assert.equal(nextReportStatus('submitted', 'revision_required'), 'revision_required');
        assert.equal(nextReportStatus('submitted', 'rejected'), 'rejected');
        assert.throws(() => nextReportStatus('draft', 'accepted'), /ERR_VALIDATE_422/);
    });
});

describe('nextMilestoneStatus', () => {
    it('menandai milestone menunggu verifikasi saat laporan diajukan', () => {
        assert.equal(nextMilestoneStatus('not_started', 'submit', 0), 'awaiting_verification');
        assert.equal(nextMilestoneStatus('in_progress', 'submit', 20), 'awaiting_verification');
        assert.equal(nextMilestoneStatus('verified', 'submit', 40), 'awaiting_verification');
        assert.throws(() => nextMilestoneStatus('completed', 'submit', 100), /selesai/);
        assert.throws(() => nextMilestoneStatus('awaiting_verification', 'submit', 0), /menunggu/);
    });

    it('mengikuti keputusan dan kumulatif yang sudah disahkan', () => {
        assert.equal(nextMilestoneStatus('awaiting_verification', 'accepted', 40), 'verified');
        assert.equal(nextMilestoneStatus('awaiting_verification', 'accepted', 100), 'completed');
        assert.equal(nextMilestoneStatus('awaiting_verification', 'partial', 40), 'in_progress');
        assert.equal(nextMilestoneStatus('awaiting_verification', 'partial', 100), 'completed');
        assert.equal(nextMilestoneStatus('awaiting_verification', 'revision_required', 40), 'revision_required');
        assert.equal(nextMilestoneStatus('awaiting_verification', 'rejected', 0), 'in_progress');
        assert.equal(nextMilestoneStatus('awaiting_verification', 'rejected', 40), 'verified');
    });
});

describe('resolveApprovedIncrement', () => {
    it('mengambil klaim penuh saat diterima tanpa angka terpisah', () => {
        assert.equal(resolveApprovedIncrement('accepted', 30, null), 30);
        assert.equal(resolveApprovedIncrement('accepted', 30, 20), 20);
    });

    it('mewajibkan angka lebih kecil pada penerimaan sebagian', () => {
        assert.equal(resolveApprovedIncrement('partial', 30, 10), 10);
        assert.throws(() => resolveApprovedIncrement('partial', 30, null), /sebagian/);
        assert.throws(() => resolveApprovedIncrement('partial', 30, 30), /sebagian/);
        assert.throws(() => resolveApprovedIncrement('accepted', 30, 40), /ERR_VALIDATE_422/);
    });

    it('tidak menambah progres resmi saat revisi atau tolak', () => {
        assert.equal(resolveApprovedIncrement('rejected', 30, 30), 0);
        assert.equal(resolveApprovedIncrement('revision_required', 30, 10), 0);
    });
});

describe('assertCanDeactivateMilestone', () => {
    it('menolak menonaktifkan milestone yang sudah punya progres disahkan', () => {
        assert.throws(() => assertCanDeactivateMilestone(25, 'verified'), /ERR_VALIDATE_422/);
        assert.throws(() => assertCanDeactivateMilestone(0, 'completed'), /ERR_VALIDATE_422/);
        assert.doesNotThrow(() => assertCanDeactivateMilestone(0, 'not_started'));
        assert.doesNotThrow(() => assertCanDeactivateMilestone(0, 'in_progress'));
    });
});
