import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertVendorEditable,
    assertVerificationModelIs,
    classifyActiveEdit,
    COMPLIANCE_CHECKS,
    evaluateComplianceDecision,
    hasCriticalIdentitasChange,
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

describe('kebijakan edit penyedia Aktif', () => {
    it('classifyActiveEdit: non-kritis langsung, kritis verifikasi ulang', () => {
        for (const a of ['alamat', 'pic', 'bank', 'pengalaman'] as const) assert.equal(classifyActiveEdit(a), 'langsung');
        assert.equal(classifyActiveEdit('dokumen'), 'verifikasi_ulang');
        assert.equal(classifyActiveEdit('pengurus'), 'verifikasi_ulang');
        assert.equal(classifyActiveEdit('identitas'), 'langsung');
        assert.equal(classifyActiveEdit('identitas', { changedCritical: true }), 'verifikasi_ulang');
        assert.equal(classifyActiveEdit('file', { purpose: 'logo' }), 'langsung');
        assert.equal(classifyActiveEdit('file', { purpose: 'kop' }), 'langsung');
        assert.equal(classifyActiveEdit('file', { purpose: 'dokumen' }), 'verifikasi_ulang');
        assert.equal(classifyActiveEdit('file', { purpose: 'lampiran' }), 'verifikasi_ulang');
    });
    it('hasCriticalIdentitasChange: hanya bila kunci kritis dikirim dan berubah', () => {
        const ada = { vendor_nama: 'PT A', vendor_npwp: '12.345.678.9-012.345', vendor_telp: '021', vendor_pkp: false };
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_telp: '022' }), false);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_nama: 'PT A' }), false);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_npwp: '123456789012345' }), false);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_nama: 'PT B' }), true);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_npwp: '999999999999999' }), true);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_pkp: true }), true);
    });
    it('assertVendorEditable: Aktif hanya untuk internal atau penyedia sendiri', () => {
        assert.throws(() => assertVendorEditable('active', false), /diubah/);
        assert.doesNotThrow(() => assertVendorEditable('active', false, true));
        assert.doesNotThrow(() => assertVendorEditable('active', true));
        assert.throws(() => assertVendorEditable('pending', false, true));
        assert.throws(() => assertVendorEditable('blacklisted', true, true));
    });
});
