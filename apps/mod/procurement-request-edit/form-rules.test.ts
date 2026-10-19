import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave, validateItemPr } from './form-rules.js';

/** Isian lengkap untuk uji. */
const FULL = {
    proc_req_judul: 'Pengadaan ATK',
    tahun_anggaran: 2026,
    organisasi_id: 'org-1',
    item_count: 2,
    alokasi_valid: true,
    metode_id: 'm1',
    jenis_pengadaan_id: 'j1',
    kategori: 'Barang',
    jenis_kontrak: 'harga-satuan',
    pagu: 1000,
    hps: 900,
    sumber_anggaran: 'CAPEX',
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
    it('hitungan nol dan flag false dianggap kosong', () => {
        const r = evaluateForm({ ...FULL, item_count: 0, alokasi_valid: false, hps: 0 });
        assert.deepEqual(
            r.sections.find((s) => s.key === 'informasi')?.missing,
            ['Minimal satu item', 'Jumlah alokasi sesuai sisa'],
        );
        assert.deepEqual(r.sections.find((s) => s.key === 'klasifikasi')?.missing?.includes('HPS (dari item)'), true);
    });
});

describe('validateForSave', () => {
    it('draf: judul, minimal satu item, alokasi valid', () => {
        assert.equal(validateForSave({ proc_req_judul: 'A', item_count: 1, alokasi_valid: true }, 'draft'), null);
        assert.match(String(validateForSave({ proc_req_judul: ' ', item_count: 1, alokasi_valid: true }, 'draft')), /Judul/);
        assert.match(String(validateForSave({ proc_req_judul: 'A', item_count: 0, alokasi_valid: true }, 'draft')), /item/);
        assert.match(String(validateForSave({ proc_req_judul: 'A', item_count: 1, alokasi_valid: false }, 'draft')), /alokasi/);
    });
    it('lanjut: metode wajib dan HPS > 0', () => {
        assert.equal(validateForSave(FULL, 'lanjut'), null);
        assert.match(String(validateForSave({ ...FULL, metode_id: '' }, 'lanjut')), /Metode/);
        assert.match(String(validateForSave({ ...FULL, hps: 0 }, 'lanjut')), /HPS/);
    });
});

describe('validateItemPr', () => {
    const ok = { nama: 'Laptop', harga_satuan: 100, sources: [{ qty_alokasi: 2, sisa_qty: 5 }] };
    it('item lengkap valid; sisa tak diketahui tidak membatasi', () => {
        assert.equal(validateItemPr(ok), null);
        assert.equal(validateItemPr({ ...ok, sources: [{ qty_alokasi: 9 }] }), null);
        // Tanpa sumber: hanya nama/harga yang divalidasi.
        assert.equal(validateItemPr({ ...ok, sources: [] }), null);
    });
    it('menolak nama kosong, jumlah melebihi sisa, total nol, dan harga negatif', () => {
        assert.match(validateItemPr({ ...ok, nama: ' ' }) ?? '', /Nama/);
        assert.match(validateItemPr({ ...ok, sources: [{ qty_alokasi: 6, sisa_qty: 5 }] }) ?? '', /melebihi sisa/);
        assert.match(validateItemPr({ ...ok, sources: [{ qty_alokasi: 0, sisa_qty: 5 }] }) ?? '', /lebih dari nol/);
        assert.match(validateItemPr({ ...ok, harga_satuan: -1 }) ?? '', /Harga/);
    });
});
