import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    applyApprovedAmendment,
    nextAmendmentStatus,
    parseAmendmentSubmit,
    type AmendmentBaseline,
} from './eprocContractAmendmentHelpers.js';

/** Baseline contoh: nilai awal tetap 1 juta meski nilai berjalan sudah pernah naik. */
function baseline(overrides: Partial<AmendmentBaseline> = {}): AmendmentBaseline {
    return {
        initialValue: 1_000_000,
        currentValue: 1_000_000,
        endDate: '2026-12-31',
        milestones: [{ id: '11111111-1111-4111-8111-111111111111', due: '2026-06-01' }],
        terms: [{ id: '22222222-2222-4222-8222-222222222222', due: '2026-07-01' }],
        history: {
            payments: [{ id: 'pay-1', amount: 100_000 }],
            progress: [{ id: 'prog-1' }],
            invoices: [{ id: 'inv-1' }],
            bast: [{ id: 'bast-1' }],
            versions: [{ id: 'ver-1', value: 1_000_000 }],
        },
        ...overrides,
    };
}

describe('applyApprovedAmendment', () => {
    it('menaikkan nilai berjalan dan mempertahankan baseline serta histori', () => {
        const source = baseline();
        const payments = source.history.payments;
        const progress = source.history.progress;
        const invoices = source.history.invoices;
        const bast = source.history.bast;
        const versions = source.history.versions;

        const result = applyApprovedAmendment(source, {
            valueDelta: 250_000,
            endDate: '2027-03-31',
            milestoneDue: [{ id: '11111111-1111-4111-8111-111111111111', due: '2026-08-01' }],
            termDue: [{ id: '22222222-2222-4222-8222-222222222222', due: '2026-09-01' }],
            paidAmount: 100_000,
        });

        assert.equal(result.initialValue, 1_000_000);
        assert.equal(result.currentValue, 1_250_000);
        assert.equal(result.endDate, '2027-03-31');
        assert.equal(result.history, source.history);
        assert.equal(result.history.payments, payments);
        assert.equal(result.history.progress, progress);
        assert.equal(result.history.invoices, invoices);
        assert.equal(result.history.bast, bast);
        assert.equal(result.history.versions, versions);
        assert.equal(result.impact.paymentCount, 1);
        assert.equal(result.impact.progressCount, 1);
        assert.equal(result.milestones.length, source.milestones.length);
        assert.equal(result.terms.length, source.terms.length);
        assert.equal(result.milestones[0].due, '2026-08-01');
        assert.equal(result.terms[0].due, '2026-09-01');
        assert.equal(source.milestones[0].due, '2026-06-01');
        assert.equal(source.initialValue, 1_000_000);
    });

    it('addendum kedua tetap menjaga nilai awal', () => {
        const result = applyApprovedAmendment(baseline({ currentValue: 1_250_000 }), {
            valueDelta: 50_000,
            paidAmount: 100_000,
        });
        assert.equal(result.initialValue, 1_000_000);
        assert.equal(result.currentValue, 1_300_000);
        assert.equal(result.history.payments.length, 1);
        assert.equal(result.history.progress.length, 1);
    });

    it('menolak penurunan yang jatuh di bawah pembayaran yang sudah lunas', () => {
        const source = baseline();
        assert.throws(
            () => applyApprovedAmendment(source, { valueDelta: -900_000, paidAmount: 200_000 }),
            /ERR_VALIDATE_422:.*sudah lunas/,
        );
        assert.equal(source.history.payments.length, 1);
        assert.equal(source.currentValue, 1_000_000);
    });

    it('menolak nilai berjalan negatif dan milestone yang tidak ada', () => {
        assert.throws(
            () => applyApprovedAmendment(baseline(), { valueDelta: -1_000_001, paidAmount: 0 }),
            /ERR_VALIDATE_422:.*negatif/,
        );
        assert.throws(
            () => applyApprovedAmendment(baseline(), {
                valueDelta: 0,
                milestoneDue: [{ id: '33333333-3333-4333-8333-333333333333', due: '2026-08-01' }],
            }),
            /ERR_VALIDATE_422:.*Milestone/,
        );
    });
});

describe('nextAmendmentStatus', () => {
    it('hanya memutuskan addendum yang menunggu', () => {
        assert.equal(nextAmendmentStatus('submitted', 'approve'), 'approved');
        assert.equal(nextAmendmentStatus('submitted', 'reject'), 'rejected');
        assert.throws(() => nextAmendmentStatus('approved', 'approve'), /ERR_VALIDATE_422/);
        assert.throws(() => nextAmendmentStatus('draft', 'reject'), /ERR_VALIDATE_422/);
    });
});

describe('parseAmendmentSubmit', () => {
    it('menormalkan delta, tanggal, dan tautan', () => {
        const parsed = parseAmendmentSubmit({
            reason: 'Perluasan lingkup',
            effective_date: '2026-11-01',
            value_delta: 150000.126,
            document_url: 'https://berkas.example/addendum.pdf',
            end_date: '2027-01-31',
        });
        assert.equal(parsed.alasan, 'Perluasan lingkup');
        assert.equal(parsed.efektif, '2026-11-01');
        assert.equal(parsed.delta, 150000.13);
        assert.equal(parsed.url, 'https://berkas.example/addendum.pdf');
        assert.equal(parsed.selesai, '2027-01-31');
        assert.equal(parsed.nomor, null);
    });
});
