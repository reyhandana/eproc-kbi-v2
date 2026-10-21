import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, validateItemRincian } from './form-rules.js';

/** Isian lengkap untuk uji. */
const FULL = {
    request_judul: 'Pengadaan Laptop',
    request_tanggal: new Date(),
    organisasi_id: 'org-1',
    request_kategori: 'Jasa Lainnya',
    request_tanggal_dibutuhkan: new Date('2026-11-05'),
    request_justifikasi: 'Menunjang kegiatan belajar mengajar.',
    request_sumber_anggaran: 'CAPEX',
    request_pagu: 1000,
    request_lokasi: 'Jakarta',
    lingkup_lengkap: true,
};

describe('evaluateForm', () => {
    it('isian kosong → 0% dan semua bagian belum lengkap', () => {
        const r = evaluateForm({});
        assert.equal(r.percent, 0);
        assert.equal(r.total, 9);
        assert.ok(r.sections.every((s) => !s.complete));
    });
    it('isian lengkap → maks. 90%', () => {
        const r = evaluateForm(FULL);
        assert.equal(r.percent, 90);
        assert.ok(r.sections.every((s) => s.complete));
    });
    it('pagu nol dan flag false dianggap kosong', () => {
        const r = evaluateForm({ ...FULL, request_pagu: 0, lingkup_lengkap: false });
        assert.deepEqual(r.sections.find((s) => s.key === 'anggaran')?.missing, ['Pagu']);
        assert.equal(r.sections.find((s) => s.key === 'lingkup')?.complete, false);
    });
});

describe('validateForSave', () => {
    it('draf hanya butuh nama kegiatan', () => {
        assert.equal(validateForSave({ request_judul: 'A' }, 'draft'), null);
        assert.match(String(validateForSave({ request_judul: '  ' }, 'draft')), /Nama kegiatan/);
    });
    it('lanjut: kategori, tanggal dibutuhkan, justifikasi, lingkup', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        assert.match(String(validateForSave({ ...FULL, request_kategori: '' }, 'lanjut')), /Kategori/);
        assert.match(String(validateForSave({ ...FULL, request_tanggal_dibutuhkan: null }, 'lanjut')), /dibutuhkan/);
        assert.match(String(validateForSave({ ...FULL, request_justifikasi: '' }, 'lanjut')), /Justifikasi/);
        assert.match(String(validateForSave({ ...FULL, lingkup_lengkap: false }, 'lanjut')), /daftar kebutuhan/);
    });
});

describe('validateItemRincian', () => {
    const ok = { request_lingkup_item_nama: 'Laptop', request_lingkup_item_qty: 2, request_lingkup_item_harga_satuan: 15000000 };
    it('baris lengkap valid; harga boleh kosong', () => {
        assert.equal(validateItemRincian(ok), null);
        assert.equal(validateItemRincian({ ...ok, request_lingkup_item_harga_satuan: null }), null);
        // Draf: jumlah boleh kosong/nol.
        assert.equal(validateItemRincian({ ...ok, request_lingkup_item_qty: null }), null);
        assert.equal(validateItemRincian({ ...ok, request_lingkup_item_qty: 0 }), null);
    });
    it('menolak nama kosong, jumlah negatif/bukan angka, dan harga negatif', () => {
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_nama: '  ' }) ?? '', /Nama/);
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_qty: -1 }) ?? '', /Jumlah/);
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_qty: 'abc' }) ?? '', /Jumlah/);
        assert.match(validateItemRincian({ ...ok, request_lingkup_item_harga_satuan: -5 }) ?? '', /Harga/);
    });
});
