import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

/** Isian lengkap untuk uji. */
const FULL = {
    paket_judul: 'Pengadaan ATK',
    paket_pic_user_id: 'u1',
    proc_req_count: 2,
    item_count: 3,
    metode_id: 'm1',
    jenis_pengadaan_id: 'j1',
    kategori: 'Barang',
    jenis_kontrak: 'harga-satuan',
    paket_pagu: 1000,
    hps: 900,
    sumber_anggaran: 'RKAP',
    tgl_mulai: '2026-06-01',
    tahap_count: 3,
    persyaratan_count: 2,
    tim_count: 1,
    vendor_count: 2,
};

describe('evaluateForm', () => {
    it('kosong → 0%, lengkap → 100%', () => {
        const kosong = evaluateForm({});
        assert.equal(kosong.percent, 0);
        assert.equal(kosong.total, 16);
        assert.ok(kosong.sections.every((s) => !s.complete));
        const penuh = evaluateForm(FULL);
        assert.equal(penuh.percent, 100);
        assert.ok(penuh.sections.every((s) => s.complete));
    });

    it('hitungan nol dan HPS nol dianggap belum terisi', () => {
        const r = evaluateForm({ ...FULL, vendor_count: 0, hps: 0 });
        const tim = r.sections.find((s) => s.key === 'tim');
        const anggaran = r.sections.find((s) => s.key === 'anggaran');
        assert.deepEqual(tim?.missing, ['Penyedia diundang']);
        assert.deepEqual(anggaran?.missing, ['HPS (dari item)']);
    });
});

describe('validateForSave', () => {
    it('judul dan sumber wajib sejak draf', () => {
        assert.match(validateForSave({ ...FULL, paket_judul: ' ' }, 'draft') ?? '', /Judul/);
        assert.match(validateForSave({ ...FULL, proc_req_count: 0 }, 'draft') ?? '', /Procurement Request/);
        assert.equal(validateForSave({ paket_judul: 'A', proc_req_count: 1 }, 'draft'), null);
    });

    it('lanjutkan butuh metode, HPS, dan tahapan', () => {
        assert.match(validateForSave({ ...FULL, metode_id: null }, 'lanjut') ?? '', /Metode/);
        assert.match(validateForSave({ ...FULL, hps: 0 }, 'lanjut') ?? '', /HPS/);
        assert.match(validateForSave({ ...FULL, tahap_count: 0 }, 'lanjut') ?? '', /tahapan/);
        assert.equal(validateForSave(FULL, 'lanjut'), null);
    });
});
