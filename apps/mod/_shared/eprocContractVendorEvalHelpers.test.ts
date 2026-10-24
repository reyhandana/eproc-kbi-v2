import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertCanEditScores,
    EVAL_BLOCKS_VENDOR,
    nextReviewStatus,
    planRevision,
    summarizeVendor,
    weightedTotal,
} from './eprocContractVendorEvalHelpers.js';

/** Contoh requirement §10.2: 35/25/20/10/10. */
const SAMPLE = [
    { weight: 35, score: 80 },
    { weight: 25, score: 60 },
    { weight: 20, score: 90 },
    { weight: 10, score: 70 },
    { weight: 10, score: 100 },
];

describe('weightedTotal', () => {
    it('mengalikan skor dengan bobot pada skala 0-100', () => {
        assert.equal(weightedTotal(SAMPLE, '0-100'), 78);
    });

    it('menolak bobot yang tidak berjumlah 100', () => {
        assert.throws(
            () => weightedTotal([{ weight: 50, score: 80 }, { weight: 40, score: 80 }], '0-100'),
            /100 persen/,
        );
    });

    it('menormalisasi skala 1-5 ke 0-100 sebelum dikali bobot', () => {
        assert.equal(weightedTotal([{ weight: 100, score: 4 }], '1-5'), 80);
        assert.equal(weightedTotal(SAMPLE.map((row) => ({ weight: row.weight, score: 5 })), '1-5'), 100);
    });
});

describe('planRevision', () => {
    it('menolak revisi final tanpa alasan', () => {
        assert.throws(
            () => assertCanEditScores('finalized', '  '),
            /alasan/,
        );
    });

    it('menyimpan histori lalu membuka draf', () => {
        const next = planRevision({
            status: 'finalized',
            total: 78,
            reason: 'Salah input kualitas',
            history: [],
            at: '2026-10-24T08:00:00.000Z',
            by: 'penilai',
        });
        assert.equal(next.status, 'draft');
        assert.equal(next.history.length, 1);
        assert.equal(next.history[0]?.previous_total, 78);
        assert.equal(next.history[0]?.reason, 'Salah input kualitas');
    });
});

describe('nextReviewStatus', () => {
    it('mengikuti ajukan, tinjau, setujui, lalu final', () => {
        assert.equal(nextReviewStatus('draft', 'submit'), 'submitted');
        assert.equal(nextReviewStatus('submitted', 'approve', 'tinjau'), 'under_review');
        assert.equal(nextReviewStatus('under_review', 'approve', 'setujui'), 'approved');
        assert.equal(nextReviewStatus('approved', 'finalize'), 'finalized');
    });
});

describe('summarizeVendor', () => {
    it('tidak memblokir penyedia walaupun nilai di bawah ambang', () => {
        const summary = summarizeVendor([
            { total: 40, nilaiLulus: 70, status: 'finalized' },
            { total: 90, nilaiLulus: 70, status: 'finalized' },
        ]);
        assert.equal(summary.average, 65);
        assert.equal(summary.belowPassing, 1);
        assert.equal(summary.blocksVendor, false);
        assert.equal(EVAL_BLOCKS_VENDOR, false);
    });
});
