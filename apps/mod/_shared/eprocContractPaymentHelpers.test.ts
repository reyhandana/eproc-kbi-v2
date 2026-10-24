import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertExternalTransactionBind,
    assertInvoiceRequirementsMet,
    assertPaidWithinApproved,
    assertTermTotalsMatchCurrentValue,
    assertTermTotalsWithinCurrentValue,
    deriveTermStatus,
    nextInvoiceStatus,
    nextPaymentStatus,
    nextTermStatus,
    softRequirementGap,
} from './eprocContractPaymentHelpers.js';

describe('assertTermTotalsMatchCurrentValue', () => {
    it('menerima jumlah nilai termin yang sama dengan nilai berjalan', () => {
        assert.doesNotThrow(() => assertTermTotalsMatchCurrentValue([
            { tipe: 'term', nilai: 600_000 },
            { tipe: 'term', nilai: 400_000 },
            { tipe: 'advance', nilai: 100_000 },
            { tipe: 'retention', nilai: 50_000 },
        ], 1_000_000));
    });

    it('menerima persen termin yang berjumlah 100', () => {
        assert.doesNotThrow(() => assertTermTotalsMatchCurrentValue([
            { tipe: 'term', persen: 60 },
            { tipe: 'term', persen: 40 },
        ], 1_000_000));
    });

    it('menolak total termin yang tidak sama dengan nilai berjalan', () => {
        assert.throws(
            () => assertTermTotalsMatchCurrentValue([
                { tipe: 'term', nilai: 700_000 },
                { tipe: 'term', nilai: 400_000 },
            ], 1_000_000),
            /ERR_VALIDATE_422:.*nilai kontrak/,
        );
        assert.throws(
            () => assertTermTotalsMatchCurrentValue([], 1_000_000),
            /ERR_VALIDATE_422/,
        );
    });
});

describe('assertTermTotalsWithinCurrentValue', () => {
    it('mengizinkan jadwal yang belum penuh dan menolak yang melebihi', () => {
        assert.doesNotThrow(() => assertTermTotalsWithinCurrentValue([
            { tipe: 'term', nilai: 400_000 },
        ], 1_000_000));
        assert.throws(
            () => assertTermTotalsWithinCurrentValue([
                { tipe: 'term', nilai: 1_100_000 },
            ], 1_000_000),
            /ERR_VALIDATE_422:.*melebihi/,
        );
    });
});

describe('assertExternalTransactionBind', () => {
    it('mengizinkan transaksi baru atau pembaruan pada tagihan yang sama', () => {
        assert.doesNotThrow(() => assertExternalTransactionBind(null, 'req-1'));
        assert.doesNotThrow(() => assertExternalTransactionBind(undefined, 'req-1'));
        assert.doesNotThrow(() => assertExternalTransactionBind('req-1', 'req-1'));
    });

    it('menolak id eksternal yang sudah terikat tagihan lain', () => {
        assert.throws(
            () => assertExternalTransactionBind('req-1', 'req-2'),
            /ERR_VALIDATE_422:.*transaksi eksternal/,
        );
    });
});

describe('assertPaidWithinApproved', () => {
    it('menolak pembayaran yang melebihi nilai yang disetujui', () => {
        assert.doesNotThrow(() => assertPaidWithinApproved(400, 600, 1_000, 'paid'));
        assert.doesNotThrow(() => assertPaidWithinApproved(900, 500, 1_000, 'failed'));
        assert.throws(
            () => assertPaidWithinApproved(600, 500, 1_000, 'paid'),
            /ERR_VALIDATE_422:.*disetujui/,
        );
    });
});

describe('nextInvoiceStatus', () => {
    it('mengajukan draf atau revisi dan memetakan keputusan keuangan', () => {
        assert.equal(nextInvoiceStatus('draft', 'submit'), 'submitted');
        assert.equal(nextInvoiceStatus('revision_required', 'submit'), 'submitted');
        assert.equal(nextInvoiceStatus('submitted', 'start_review'), 'under_review');
        assert.equal(nextInvoiceStatus('submitted', 'approve'), 'approved');
        assert.equal(nextInvoiceStatus('under_review', 'revision'), 'revision_required');
        assert.equal(nextInvoiceStatus('under_review', 'reject'), 'rejected');
        assert.equal(nextInvoiceStatus('draft', 'cancel'), 'cancelled');
    });

    it('menolak aksi di luar matriks status tagihan', () => {
        assert.throws(() => nextInvoiceStatus('approved', 'submit'), /ERR_VALIDATE_422/);
        assert.throws(() => nextInvoiceStatus('rejected', 'approve'), /ERR_VALIDATE_422/);
        assert.throws(() => nextInvoiceStatus('draft', 'approve'), /ERR_VALIDATE_422/);
        assert.throws(() => nextInvoiceStatus('paid', 'submit'), /ERR_VALIDATE_422/);
    });
});

describe('nextPaymentStatus', () => {
    it('mengikuti matriks status pembayaran dan idempoten pada status yang sama', () => {
        assert.equal(nextPaymentStatus('', 'pending'), 'pending');
        assert.equal(nextPaymentStatus('pending', 'processing'), 'processing');
        assert.equal(nextPaymentStatus('processing', 'paid'), 'paid');
        assert.equal(nextPaymentStatus('paid', 'paid'), 'paid');
        assert.equal(nextPaymentStatus('paid', 'reversed'), 'reversed');
        assert.equal(nextPaymentStatus('failed', 'processing'), 'processing');
        assert.throws(() => nextPaymentStatus('reversed', 'paid'), /ERR_VALIDATE_422/);
        assert.throws(() => nextPaymentStatus('pending', 'reversed'), /ERR_VALIDATE_422/);
        assert.throws(() => nextPaymentStatus('paid', 'settled'), /ERR_VALIDATE_422/);
    });
});

describe('nextTermStatus', () => {
    it('mengikuti matriks status termin', () => {
        assert.equal(nextTermStatus('scheduled', 'eligible'), 'eligible');
        assert.equal(nextTermStatus('eligible', 'invoice'), 'invoiced');
        assert.equal(nextTermStatus('invoiced', 'partial'), 'partially_paid');
        assert.equal(nextTermStatus('partially_paid', 'settle'), 'paid');
        assert.equal(nextTermStatus('eligible', 'hold'), 'on_hold');
        assert.equal(nextTermStatus('on_hold', 'release'), 'scheduled');
        assert.throws(() => nextTermStatus('paid', 'hold'), /ERR_VALIDATE_422/);
        assert.throws(() => nextTermStatus('scheduled', 'settle'), /ERR_VALIDATE_422/);
    });
});

describe('deriveTermStatus', () => {
    it('menurunkan status termin dari nilai disetujui dan yang sudah dibayar', () => {
        assert.equal(deriveTermStatus({
            current: 'invoiced',
            approvedAmount: 1_000,
            paidAmount: 0,
            hasActiveInvoice: true,
        }), 'invoiced');
        assert.equal(deriveTermStatus({
            current: 'invoiced',
            approvedAmount: 1_000,
            paidAmount: 400,
            hasActiveInvoice: true,
        }), 'partially_paid');
        assert.equal(deriveTermStatus({
            current: 'partially_paid',
            approvedAmount: 1_000,
            paidAmount: 1_000,
            hasActiveInvoice: true,
        }), 'paid');
        assert.equal(deriveTermStatus({
            current: 'on_hold',
            approvedAmount: 1_000,
            paidAmount: 0,
            hasActiveInvoice: false,
        }), 'on_hold');
    });
});

describe('assertInvoiceRequirementsMet', () => {
    it('menolak persetujuan tanpa BAST disetujui dan menerima bila BAST sudah disetujui', () => {
        assert.throws(
            () => assertInvoiceRequirementsMet([{ tipe: 'bast', evidence_status: null }]),
            /BAST/,
        );
        assert.throws(
            () => assertInvoiceRequirementsMet([{ tipe: 'bast', evidence_status: 'submitted' }]),
            /BAST/,
        );
        const ok = assertInvoiceRequirementsMet([{ tipe: 'bast', evidence_status: 'approved' }]);
        assert.deepEqual(ok.unmet, []);
        assert.equal(ok.overridden, false);
    });

    it('mengizinkan pengecualian hanya bila catatan terisi', () => {
        assert.throws(
            () => assertInvoiceRequirementsMet(
                [{ tipe: 'bast', evidence_status: 'draft' }],
                { override: true, note: '  ' },
            ),
            /Catatan/,
        );
        const waived = assertInvoiceRequirementsMet(
            [{ tipe: 'bast', evidence_status: null }],
            { override: true, note: 'Uang muka sesuai kontrak' },
        );
        assert.equal(waived.overridden, true);
        assert.deepEqual(waived.unmet, ['BAST']);
    });
});

describe('softRequirementGap', () => {
    it('mencatat syarat yang belum terpenuhi tanpa menolak pengajuan', () => {
        const note = softRequirementGap([
            { tipe: 'manual', status: 'pending' },
            { tipe: 'milestone', status: 'met' },
            { tipe: 'bast', status: null },
        ]);
        assert.match(note, /manual/);
        assert.match(note, /bast/);
        assert.equal(softRequirementGap([
            { tipe: 'manual', status: 'met' },
            { tipe: 'milestone', status: 'verified' },
        ]), '');
    });
});
