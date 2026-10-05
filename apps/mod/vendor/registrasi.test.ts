import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { generateVendorPassword } from '../_shared/vendorPassword.js';
import {
    isValidEmail,
    isValidPhone,
    resendEligibility,
    validateSelfRegistration,
} from '../_shared/eprocVendorHelpers.js';

/** Payload badan usaha lengkap. */
const BADAN = {
    tipe: 'badan',
    pj_nama: 'Budi Santoso',
    pj_telp: '0812-3456-7890',
    perusahaan_nama: 'PT Maju Jaya',
    perusahaan_alamat: 'Jl. Merdeka 1',
    perusahaan_telp: '021 555 1234',
    email: 'Budi@MajuJaya.co.id',
    setuju_policy: true,
    setuju_terms: true,
};

describe('validateSelfRegistration', () => {
    it('badan usaha: normalisasi email huruf kecil dan telepon tanpa spasi/strip', () => {
        const r = validateSelfRegistration(BADAN);
        assert.equal(r.email, 'budi@majujaya.co.id');
        assert.equal(r.pjTelp, '081234567890');
        assert.equal(r.perusahaanTelp, '0215551234');
        assert.equal(r.perusahaanNama, 'PT Maju Jaya');
    });
    it('perorangan: tidak butuh data perusahaan', () => {
        const r = validateSelfRegistration({ tipe: 'perorangan', pj_nama: 'Siti', pj_telp: '08111111111', email: 'siti@mail.com', setuju_policy: true, setuju_terms: true });
        assert.equal(r.tipe, 'perorangan');
        assert.equal(r.perusahaanNama, null);
    });
    it('menolak tipe asing, field wajib kosong, email/telepon salah, persetujuan belum dicentang', () => {
        assert.throws(() => validateSelfRegistration({ ...BADAN, tipe: 'x' }), /tipe vendor/);
        assert.throws(() => validateSelfRegistration({ ...BADAN, perusahaan_nama: ' ' }), /Nama perusahaan wajib/);
        assert.throws(() => validateSelfRegistration({ ...BADAN, email: 'bukan-email' }), /email tidak valid/);
        assert.throws(() => validateSelfRegistration({ ...BADAN, pj_telp: '12ab' }), /8–16 digit/);
        assert.throws(() => validateSelfRegistration({ ...BADAN, setuju_terms: false }), /menyetujui/);
    });
});

describe('validasi kecil', () => {
    it('email dan telepon', () => {
        assert.equal(isValidEmail('a@b.co'), true);
        assert.equal(isValidEmail('a b@c.co'), false);
        assert.equal(isValidPhone('+6281234567890'), true);
        assert.equal(isValidPhone('1234567'), false);
    });
});

describe('generateVendorPassword', () => {
    it('12 karakter dengan huruf besar, kecil, angka, simbol; tidak berulang', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 50; i += 1) {
            const p = generateVendorPassword();
            assert.equal(p.length, 12);
            assert.match(p, /[A-Z]/);
            assert.match(p, /[a-z]/);
            assert.match(p, /\d/);
            assert.match(p, /[!@#$%&*?]/);
            seen.add(p);
        }
        assert.equal(seen.size, 50);
    });
});

describe('resendEligibility', () => {
    const now = new Date('2026-10-05T10:00:00Z');
    const lama = new Date('2026-10-05T09:00:00Z');
    it('boleh kirim ulang: akun mandiri, belum login, Draft, lewat jeda', () => {
        assert.equal(resendEligibility({ usernameIsEmail: true, lastLogin: null, vendorStatus: 'draft', updatedAt: lama, now }), 'ok');
    });
    it('jeda 10 menit: baru dikirim → cooldown', () => {
        assert.equal(resendEligibility({ usernameIsEmail: true, lastLogin: null, vendorStatus: 'draft', updatedAt: new Date('2026-10-05T09:55:00Z'), now }), 'cooldown');
    });
    it('ditolak bila pernah login, bukan Draft, atau username bukan email', () => {
        assert.equal(resendEligibility({ usernameIsEmail: true, lastLogin: new Date(), vendorStatus: 'draft', updatedAt: lama, now }), 'tolak');
        assert.equal(resendEligibility({ usernameIsEmail: true, lastLogin: null, vendorStatus: 'pending', updatedAt: lama, now }), 'tolak');
        assert.equal(resendEligibility({ usernameIsEmail: false, lastLogin: null, vendorStatus: 'draft', updatedAt: lama, now }), 'tolak');
    });
});
