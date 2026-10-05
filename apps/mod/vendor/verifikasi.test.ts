import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertVerificationModelIs,
    COMPLIANCE_CHECKS,
    evaluateComplianceDecision,
    mapOnboardingDecision,
} from '../_shared/eprocVendorHelpers.js';

/** Semua butir kepatuhan tercentang. */
const ALL = Object.fromEntries(COMPLIANCE_CHECKS.map((c) => [c.key, true]));

describe('assertVerificationModelIs', () => {
    it('lolos bila model sama', () => {
        assert.doesNotThrow(() => assertVerificationModelIs('drt_simple', 'drt_simple'));
    });
    it('menolak model lain; onboarding bertahap diarahkan ke Approval Vendor', () => {
        assert.throws(() => assertVerificationModelIs('compliance_review', 'drt_simple'), /model verifikasi/i);
        assert.throws(() => assertVerificationModelIs('staged_onboarding', 'compliance_review'), /Approval Vendor/);
    });
});

describe('evaluateComplianceDecision', () => {
    it('setuju wajib semua butir dicentang', () => {
        assert.throws(() => evaluateComplianceDecision('approved', { dokumen_lengkap: true }, ''), /butir pemeriksaan/);
        const r = evaluateComplianceDecision('approved', ALL, 'Aman');
        assert.equal(r.vendorStatus, 'active');
        assert.equal(r.verifikasiStatus, 'approved');
        assert.match(r.catatan, /Aman/);
    });
    it('tolak wajib alasan, butir tidak diperiksa', () => {
        assert.throws(() => evaluateComplianceDecision('rejected', {}, ' '), /Alasan/);
        const r = evaluateComplianceDecision('rejected', {}, 'NPWP tidak cocok');
        assert.equal(r.vendorStatus, 'rejected');
        assert.equal(r.catatan, 'NPWP tidak cocok');
    });
    it('keputusan tidak valid ditolak', () => {
        assert.throws(() => evaluateComplianceDecision('x', ALL, ''), /keputusan/i);
    });
});

describe('mapOnboardingDecision', () => {
    it('memetakan hasil approval dan mengabaikan yang belum selesai', () => {
        assert.deepEqual(mapOnboardingDecision('disetujui'), { vendorStatus: 'active', verifikasiStatus: 'approved' });
        assert.deepEqual(mapOnboardingDecision('ditolak'), { vendorStatus: 'rejected', verifikasiStatus: 'rejected' });
        assert.deepEqual(mapOnboardingDecision('dikembalikan'), { vendorStatus: 'draft', verifikasiStatus: 'correction' });
        assert.equal(mapOnboardingDecision('berjalan'), null);
        assert.equal(mapOnboardingDecision(undefined), null);
    });
});
