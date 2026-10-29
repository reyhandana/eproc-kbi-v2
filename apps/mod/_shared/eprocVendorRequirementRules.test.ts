import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    activationBlocked,
    assertReviewDecision,
    profileSourcesSatisfied,
    verifiedCompletion,
} from './eprocVendorRequirementRules.js';

describe('verifiedCompletion', () => {
    it('mengabaikan jenis yang tidak dihitung dan pending', () => {
        const result = verifiedCompletion([
            { kode: 'NIB', weight: 1, counted: true, critical: true, applicable: true, approvedUsable: true },
            { kode: 'AKTA_PENDIRIAN', weight: 1, counted: true, critical: true, applicable: true, approvedUsable: true },
            { kode: 'AKTA_PERUBAHAN', weight: 1, counted: true, critical: false, applicable: true, approvedUsable: false },
            { kode: 'ISO', weight: 5, counted: false, critical: false, applicable: true, approvedUsable: false },
        ]);
        assert.equal(result.percent, 67);
        assert.deepEqual(result.criticalMissing, []);
    });

    it('menandai item kritis yang belum disetujui', () => {
        const result = verifiedCompletion([
            { kode: 'NIB', weight: 1, counted: true, critical: true, applicable: true, approvedUsable: false },
        ]);
        assert.equal(result.percent, 0);
        assert.deepEqual(result.criticalMissing, ['NIB']);
    });
});

describe('activationBlocked', () => {
    it('menolak di bawah ambang', () => {
        assert.match(activationBlocked(80, 90, []) ?? '', /80%/);
    });

    it('lolos bila ambang dan kritis terpenuhi', () => {
        assert.equal(activationBlocked(90, 90, []), null);
    });
});

describe('profileSourcesSatisfied', () => {
    it('all menuntut setiap sumber, any menuntut salah satu, conditional opsional', () => {
        assert.equal(
            profileSourcesSatisfied([
                { kode: 'AKTA_PENDIRIAN', operator: 'all', selected: true },
                { kode: 'AKTA_PERUBAHAN', operator: 'conditional', selected: false },
            ]),
            true,
        );
        assert.equal(
            profileSourcesSatisfied([
                { kode: 'IZIN', operator: 'any', selected: false },
                { kode: 'IZIN2', operator: 'any', selected: true },
            ]),
            true,
        );
        assert.equal(profileSourcesSatisfied([{ kode: 'NIB', operator: 'all', selected: false }]), false);
    });
});

describe('assertReviewDecision', () => {
    it('revisi dan tolak wajib catatan', () => {
        assert.throws(() => assertReviewDecision('revision', '  '), /Catatan/);
        assert.equal(assertReviewDecision('approve', ''), 'approve');
    });
});
