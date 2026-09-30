import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, visibleSections } from './form-rules.js';

/** Isian lengkap badan usaha untuk uji. */
const FULL = {
    vendor_nama: 'PT Maju',
    vendor_npwp: '1234567890123456',
    vendor_kategori: ['Barang'],
    vendor_email: 'a@b.id',
    vendor_telp: '021',
    vendor_bidang_usaha: 'Perdagangan',
    perorangan: false,
    alamat_kantor: 'Jl. Merdeka 1',
    pic_count: 1,
    nib_count: 1,
    kbli_count: 2,
    izin_count: 1,
    akta_count: 1,
    pengurus_count: 1,
    bank_count: 1,
    pengalaman_count: 1,
};

describe('evaluateForm', () => {
    it('kosong → 0% dan semua tab belum lengkap', () => {
        const r = evaluateForm({});
        assert.equal(r.percent, 0);
        assert.equal(r.total, 15);
        assert.ok(r.sections.every((s) => !s.complete));
    });
    it('lengkap → 100%', () => {
        const r = evaluateForm(FULL);
        assert.equal(r.percent, 100);
        assert.ok(r.sections.every((s) => s.complete));
    });
    it('perorangan menyembunyikan NIB, Akta, Manajerial', () => {
        const keys = visibleSections(true).map((s) => s.key);
        assert.deepEqual(keys, ['identitas', 'pic', 'alamat', 'izin', 'pembayaran', 'pengalaman']);
        assert.equal(evaluateForm({ ...FULL, perorangan: true, nib_count: 0, akta_count: 0, pengurus_count: 0 }).percent, 100);
    });
});

describe('validateForSave', () => {
    it('draf: hanya nama wajib; NPWP bila diisi harus valid', () => {
        assert.equal(validateForSave({ vendor_nama: 'A' }, 'draft'), null);
        assert.match(String(validateForSave({ vendor_nama: ' ' }, 'draft')), /Nama/);
        assert.match(String(validateForSave({ vendor_nama: 'A', vendor_npwp: '123' }, 'draft')), /NPWP/);
    });
    it('lanjut: NPWP, kategori, alamat kantor wajib', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        assert.match(String(validateForSave({ ...FULL, vendor_npwp: '' }, 'lanjut')), /NPWP wajib/);
        assert.match(String(validateForSave({ ...FULL, vendor_kategori: [] }, 'lanjut')), /kategori/);
        assert.match(String(validateForSave({ ...FULL, alamat_kantor: '' }, 'lanjut')), /Alamat kantor/);
    });
});
