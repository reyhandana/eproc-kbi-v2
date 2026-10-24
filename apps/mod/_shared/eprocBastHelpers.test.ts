import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertBastTransition,
    assertHandoverTransition,
    bastJenisLabel,
    bastNeedsAcceptedHandover,
    bastStatusLabel,
    bastStatusSeverity,
    canAcceptHandover,
    canDecideBast,
    canSubmitBast,
    canTransitionBast,
    canTransitionHandover,
    createsNewBastDocument,
    handoverStatusForHasil,
    isBastDocumentLocked,
    openBlockerFindings,
    parseFindingDue,
    parseNonNegativeQty,
    resolveBastJenis,
    resolveBastJenisFilter,
    resolveBastLingkup,
    resolveBastSort,
    resolveBastStatusFilter,
    resolveFindingStatus,
    resolveFindingTingkat,
    resolveHandoverSort,
    resolveHandoverStep,
    resolveHandoverTipe,
    resolveInspectionHasil,
    shouldCompleteContractOnApprove,
} from './eprocBastHelpers.js';

describe('canSubmitBast / canDecideBast', () => {
    it('mengizinkan ajukan dari draf atau ditolak, dan keputusan hanya saat diajukan', () => {
        assert.equal(canSubmitBast('draft'), true);
        assert.equal(canSubmitBast('rejected'), true);
        assert.equal(canSubmitBast(null), true);
        assert.equal(canSubmitBast('submitted'), false);
        assert.equal(canSubmitBast('approved'), false);
        assert.equal(canDecideBast('submitted'), true);
        assert.equal(canDecideBast('awaiting_approval'), true);
        assert.equal(canDecideBast('draft'), false);
        assert.equal(canDecideBast('approved'), false);
        assert.equal(canDecideBast('rejected'), false);
        assert.equal(canSubmitBast('draft', true), false);
        assert.equal(isBastDocumentLocked('approved'), true);
        assert.equal(isBastDocumentLocked('voided'), true);
        assert.equal(isBastDocumentLocked('draft', true), true);
        assert.equal(isBastDocumentLocked('draft'), false);
    });
});

describe('transisi status §8.4', () => {
    it('serah terima mengikuti ajukan → jadwal → inspeksi → perbaikan → terima', () => {
        assert.equal(canTransitionHandover('submitted', 'scheduled'), true);
        assert.equal(canTransitionHandover('scheduled', 'inspecting'), true);
        assert.equal(canTransitionHandover('inspecting', 'rectification_required'), true);
        assert.equal(canTransitionHandover('inspecting', 'accepted'), true);
        assert.equal(canTransitionHandover('inspecting', 'rejected'), true);
        assert.equal(canTransitionHandover('rectification_required', 'scheduled'), true);
        assert.equal(canTransitionHandover('rectification_required', 'inspecting'), true);
        assert.equal(canTransitionHandover('submitted', 'inspecting'), false);
        assert.equal(canTransitionHandover('accepted', 'rejected'), false);
        assert.equal(canTransitionHandover('rejected', 'submitted'), false);
        assert.throws(() => assertHandoverTransition('accepted', 'inspecting'), /ERR_VALIDATE_422/);
    });

    it('BAST: draf ke menunggu, disahkan terkunci, ditolak boleh diajukan lagi', () => {
        assert.equal(canTransitionBast('draft', 'submitted'), true);
        assert.equal(canTransitionBast('draft', 'awaiting_approval'), true);
        assert.equal(canTransitionBast('submitted', 'approved'), true);
        assert.equal(canTransitionBast('awaiting_approval', 'approved'), true);
        assert.equal(canTransitionBast('awaiting_approval', 'voided'), true);
        assert.equal(canTransitionBast('submitted', 'rejected'), true);
        assert.equal(canTransitionBast('rejected', 'submitted'), true);
        assert.equal(canTransitionBast('approved', 'voided'), false);
        assert.equal(canTransitionBast('approved', 'draft'), false);
        assert.equal(canTransitionBast('voided', 'draft'), false);
        assert.throws(() => assertBastTransition('approved', 'submitted'), /ERR_VALIDATE_422/);
    });

    it('hasil inspeksi memetakan status, blocker terbuka menghalangi terima', () => {
        assert.equal(handoverStatusForHasil('accepted'), 'accepted');
        assert.equal(handoverStatusForHasil('rectification_required'), 'rectification_required');
        assert.equal(handoverStatusForHasil('rejected'), 'rejected');
        assert.equal(openBlockerFindings([{ tingkat: 'blocker', status: 'open' }]), 1);
        assert.equal(openBlockerFindings([{ tingkat: 'blocker', status: 'waived' }]), 0);
        assert.equal(openBlockerFindings([{ tingkat: 'major', status: 'open' }]), 0);
        assert.equal(canAcceptHandover([{ tingkat: 'blocker', status: 'resolved' }]), true);
        assert.equal(canAcceptHandover([{ tingkat: 'blocker', status: 'open' }]), false);
    });

    it('BAST yang sudah berjalan tidak ditimpa; pelaksanaan butuh serah terima', () => {
        assert.equal(createsNewBastDocument('approved'), true);
        assert.equal(createsNewBastDocument('submitted'), true);
        assert.equal(createsNewBastDocument('awaiting_approval'), true);
        assert.equal(createsNewBastDocument('voided'), true);
        assert.equal(createsNewBastDocument('draft'), false);
        assert.equal(createsNewBastDocument('rejected'), false);
        assert.equal(createsNewBastDocument('draft', true), true);
        assert.equal(bastNeedsAcceptedHandover('execution'), true);
        assert.equal(bastNeedsAcceptedHandover('closure'), false);
        assert.equal(bastNeedsAcceptedHandover(null), false);
    });
});

describe('isian serah terima dan temuan', () => {
    it('menafsirkan jenis, langkah, tingkat, dan jumlah', () => {
        assert.equal(resolveHandoverTipe(''), 'final');
        assert.equal(resolveHandoverTipe('PHO'), 'pho');
        assert.throws(() => resolveHandoverTipe('penuh'), /ERR_VALIDATE_422/);
        assert.equal(resolveInspectionHasil('accepted'), 'accepted');
        assert.throws(() => resolveInspectionHasil(''), /ERR_VALIDATE_422/);
        assert.equal(resolveFindingTingkat(''), 'major');
        assert.equal(resolveFindingTingkat('blocker'), 'blocker');
        assert.equal(resolveFindingStatus('waived'), 'waived');
        assert.equal(resolveHandoverStep({ step: 'jadwal' }), 'schedule');
        assert.equal(resolveHandoverStep({ hasil: 'accepted', jadwal: '2026-01-01' }), 'outcome');
        assert.equal(resolveHandoverStep({ mulai: true, jadwal: '2026-01-01' }), 'start');
        assert.equal(resolveHandoverStep({ jadwal: '2026-01-01' }), 'schedule');
        assert.throws(() => resolveHandoverStep({}), /ERR_VALIDATE_422/);
        assert.equal(parseNonNegativeQty(''), null);
        assert.equal(parseNonNegativeQty('1.5'), 1.5);
        assert.throws(() => parseNonNegativeQty(-1), /ERR_VALIDATE_422/);
        assert.equal(parseFindingDue('2026-10-24T00:00:00Z'), '2026-10-24');
        assert.equal(parseFindingDue(''), null);
        assert.deepEqual(resolveHandoverSort('handover_request_status', 'asc'), {
            column: 'h.handover_request_status',
            dir: 'asc',
        });
        assert.deepEqual(resolveHandoverSort('drop', 'desc'), {
            column: 'h.created_at',
            dir: 'desc',
        });
    });
});

describe('resolveBastJenis', () => {
    it('mengosongkan menjadi penutupan agar baris lama tetap closure', () => {
        assert.equal(resolveBastJenis(null), 'closure');
        assert.equal(resolveBastJenis(''), 'closure');
        assert.equal(resolveBastJenis('  '), 'closure');
        assert.equal(resolveBastJenis('closure'), 'closure');
        assert.equal(resolveBastJenis('execution'), 'execution');
    });

    it('menolak jenis yang tidak dikenal', () => {
        assert.throws(() => resolveBastJenis('final'), /ERR_VALIDATE_422/);
    });
});

describe('resolveBastLingkup', () => {
    it('menerima lingkup yang diizinkan dan kosong menjadi null', () => {
        assert.equal(resolveBastLingkup(null), null);
        assert.equal(resolveBastLingkup(''), null);
        assert.equal(resolveBastLingkup('partial'), 'partial');
        assert.equal(resolveBastLingkup('final'), 'final');
        assert.equal(resolveBastLingkup('FHO'), 'fho');
    });

    it('menolak lingkup di luar daftar', () => {
        assert.throws(() => resolveBastLingkup('penuh'), /ERR_VALIDATE_422/);
    });
});

describe('filter daftar', () => {
    it('status kosong berarti semua, jenis kosong berarti semua', () => {
        assert.equal(resolveBastStatusFilter(''), null);
        assert.equal(resolveBastStatusFilter('semua'), null);
        assert.equal(resolveBastStatusFilter('submitted'), 'submitted');
        assert.equal(resolveBastStatusFilter('aneh'), null);
        assert.equal(resolveBastJenisFilter(''), null);
        assert.equal(resolveBastJenisFilter('execution'), 'execution');
    });

    it('jenis filter yang tidak dikenal ditolak', () => {
        assert.throws(() => resolveBastJenisFilter('campuran'), /ERR_VALIDATE_422/);
    });
});

describe('shouldCompleteContractOnApprove', () => {
    it('hanya penutupan yang menyelesaikan kontrak', () => {
        assert.equal(shouldCompleteContractOnApprove('closure'), true);
        assert.equal(shouldCompleteContractOnApprove(null), true);
        assert.equal(shouldCompleteContractOnApprove(''), true);
        assert.equal(shouldCompleteContractOnApprove('execution'), false);
    });
});

describe('label dan urutan', () => {
    it('memetakan label dan severity', () => {
        assert.equal(bastStatusLabel('submitted'), 'Diajukan');
        assert.equal(bastStatusLabel(''), '');
        assert.equal(bastJenisLabel('execution'), 'Pelaksanaan');
        assert.equal(bastJenisLabel(null), 'Penutupan');
        assert.equal(bastStatusSeverity('approved'), 'success');
        assert.equal(bastStatusSeverity('draft'), 'secondary');
    });

    it('whitelist urutan jatuh ke waktu buat bila kolom asing', () => {
        assert.deepEqual(resolveBastSort('bast_nomor', 'asc'), {
            column: 'b.bast_nomor',
            dir: 'asc',
        });
        assert.deepEqual(resolveBastSort('drop_table', 'desc'), {
            column: 'b.created_at',
            dir: 'desc',
        });
        assert.deepEqual(resolveBastSort('bast_status', 'ASC'), {
            column: 'b.bast_status',
            dir: 'asc',
        });
    });
});
