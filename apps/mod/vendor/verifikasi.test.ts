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
    vendorUbahMarks,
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
        assert.deepEqual(mapOnboardingDecision('disetujui'), { vendorStatus: 'active', verifikasiStatus: 'approved', pengajuan: 'disetujui' });
        assert.deepEqual(mapOnboardingDecision('ditolak'), { vendorStatus: 'pending', verifikasiStatus: 'rejected', pengajuan: 'ditolak' });
        assert.deepEqual(mapOnboardingDecision('dikembalikan'), { vendorStatus: 'pending', verifikasiStatus: 'correction', pengajuan: 'dikembalikan' });
        assert.equal(mapOnboardingDecision('berjalan'), null);
        assert.equal(mapOnboardingDecision(undefined), null);
    });
});

describe('kebijakan edit penyedia Aktif', () => {
    it('classifyActiveEdit: non-kritis langsung, kritis verifikasi ulang', () => {
        for (const a of ['alamat', 'pic', 'bank', 'pengalaman'] as const) assert.equal(classifyActiveEdit(a), 'langsung');
        assert.equal(classifyActiveEdit('dokumen'), 'langsung');
        assert.equal(classifyActiveEdit('pengurus'), 'verifikasi_ulang');
        assert.equal(classifyActiveEdit('identitas'), 'langsung');
        assert.equal(classifyActiveEdit('identitas', { changedCritical: true }), 'verifikasi_ulang');
        assert.equal(classifyActiveEdit('file', { purpose: 'logo' }), 'langsung');
        assert.equal(classifyActiveEdit('file', { purpose: 'kop' }), 'langsung');
        assert.equal(classifyActiveEdit('file', { purpose: 'dokumen' }), 'langsung');
        assert.equal(classifyActiveEdit('file', { purpose: 'lampiran' }), 'langsung');
    });
    it('hasCriticalIdentitasChange: hanya bila kunci kritis dikirim dan berubah', () => {
        const ada = { vendor_nama: 'PT A', vendor_npwp: '12.345.678.9-012.345', vendor_telp: '021', vendor_pkp: false };
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_telp: '022' }), false);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_nama: 'PT A' }), false);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_npwp: '123456789012345' }), false);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_nama: 'PT B' }), true);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_npwp: '999999999999999' }), true);
        assert.equal(hasCriticalIdentitasChange(ada, { vendor_pkp: true }), true);
        assert.equal(hasCriticalIdentitasChange({ vendor_pkp: null }, { vendor_pkp: false }), false);
    });
    it('assertVendorEditable: Aktif hanya untuk internal atau penyedia sendiri', () => {
        assert.throws(() => assertVendorEditable('active', false), /diubah/);
        assert.doesNotThrow(() => assertVendorEditable('active', false, true));
        assert.doesNotThrow(() => assertVendorEditable('active', true));
        assert.throws(() => assertVendorEditable('pending', false, true));
        assert.throws(() => assertVendorEditable('blacklisted', true, true));
    });
});

describe('vendorUbahMarks', () => {
    const dasar = { aksi: 'insert', waktu: '2026-01-01T00:00:00.000Z', sebelum: null, sesudah: { vendor_nama: 'PT A', vendor_email: 'a@x.id' } };

    it('nama yang disimpan draf bertanda Diubah; isian yang sama tidak', () => {
        const marks = vendorUbahMarks(
            [dasar, { aksi: 'update', waktu: '2026-02-01T00:00:00.000Z', sebelum: { vendor_nama: 'PT A', vendor_email: 'a@x.id' }, sesudah: { vendor_nama: 'PT B', vendor_email: 'a@x.id', save_mode: 'workflow' } }],
            { vendor_nama: 'PT B', vendor_email: 'a@x.id' },
        );
        assert.equal(marks.vendor_nama, 'diubah');
        assert.equal(marks.vendor_email, undefined);
    });

    it('setelah diajukan menjadi peninjauan, lalu hilang bila disetujui', () => {
        const ubah = { aksi: 'update', waktu: '2026-02-01T00:00:00.000Z', sebelum: { vendor_nama: 'PT A' }, sesudah: { vendor_nama: 'PT B', save_mode: 'workflow' } };
        const ajukan = { aksi: 'submit', waktu: '2026-02-02T00:00:00.000Z', sebelum: { vendor_nama: 'PT B' }, sesudah: { vendor_status: 'pending' } };
        assert.equal(vendorUbahMarks([dasar, ubah, ajukan], { vendor_nama: 'PT B' }).vendor_nama, 'peninjauan');
        const setuju = { aksi: 'verify', waktu: '2026-02-03T00:00:00.000Z', sebelum: { vendor_nama: 'PT B' }, sesudah: { status: 'active' } };
        assert.deepEqual(vendorUbahMarks([dasar, ubah, ajukan, setuju], { vendor_nama: 'PT B' }), {});
    });

    it('justifikasi kepatuhan (finalize) aktif membersihkan peninjauan identitas', () => {
        const ubah = {
            aksi: 'update',
            waktu: '2026-02-01T00:00:00.000Z',
            sebelum: { vendor_nama: 'PT A', vendor_email: 'a@x.id' },
            sesudah: { vendor_nama: 'PT B', vendor_email: 'b@x.id', save_mode: 'workflow' },
        };
        const ajukan = { aksi: 'submit', waktu: '2026-02-02T00:00:00.000Z', sebelum: null, sesudah: { vendor_status: 'pending' } };
        const finalize = {
            aksi: 'finalize',
            waktu: '2026-02-03T00:00:00.000Z',
            sebelum: { vendor_nama: 'PT B', vendor_email: 'b@x.id', vendor_status: 'pending' },
            sesudah: { vendor_status: 'active', keterangan: 'Lolos' },
        };
        const current = { vendor_nama: 'PT B', vendor_email: 'b@x.id', vendor_status: 'active' };
        assert.equal(vendorUbahMarks([dasar, ubah, ajukan], current).vendor_nama, 'peninjauan');
        assert.deepEqual(vendorUbahMarks([dasar, ubah, ajukan, finalize], current), {});
    });

    it('finalize aktif dengan jejak audit lama (hanya status) tetap membersihkan peninjauan', () => {
        const ubah = { aksi: 'update', waktu: '2026-02-01T00:00:00.000Z', sebelum: { vendor_nama: 'PT A' }, sesudah: { vendor_nama: 'PT B' } };
        const ajukan = { aksi: 'submit', waktu: '2026-02-02T00:00:00.000Z', sebelum: null, sesudah: { vendor_status: 'pending' } };
        const finalizeLegacy = {
            aksi: 'finalize',
            waktu: '2026-02-03T00:00:00.000Z',
            sebelum: { vendor_status: 'pending' },
            sesudah: { vendor_status: 'active' },
        };
        assert.deepEqual(
            vendorUbahMarks([dasar, ubah, ajukan, finalizeLegacy], { vendor_nama: 'PT B', vendor_status: 'active' }),
            {},
        );
    });

    it('perubahan lewat akun staf tetap Diubah sampai disetujui ulang', () => {
        const marks = vendorUbahMarks(
            [
                dasar,
                { aksi: 'verify', waktu: '2026-01-15T00:00:00.000Z', sebelum: { vendor_nama: 'PT A' }, sesudah: { status: 'active' } },
                { aksi: 'update', waktu: '2026-02-01T00:00:00.000Z', sebelum: { vendor_nama: 'PT A' }, sesudah: { vendor_nama: 'PT C', save_mode: 'langsung' } },
            ],
            { vendor_nama: 'PT C' },
        );
        assert.equal(marks.vendor_nama, 'diubah');
    });
});
