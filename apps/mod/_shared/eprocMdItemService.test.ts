import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mapMdItemPicklistRow, normalizeKodeItem, parseMdItemInput } from './eprocMdItemService.js';

describe('mapMdItemPicklistRow', () => {
    it('label memakai nomor dan menyertakan jalur', () => {
        const row = mapMdItemPicklistRow({
            item_id: 'c',
            item_kode: 'alat_berat',
            item_nama: 'Alat Berat',
            item_nomor: '1.1.1',
            item_jalur: 'Barang › Barang Konstruksi',
            item_harga_satuan: 0,
            jenis_pengadaan_id: 'jp-barang',
        });
        assert.equal(row.label, '1.1.1 Alat Berat');
        assert.equal(row.item_jalur, 'Barang › Barang Konstruksi');
        assert.equal(row.jenis_pengadaan_id, 'jp-barang');
    });
    it('tanpa nomor tetap kode dan nama', () => {
        const row = mapMdItemPicklistRow({ item_id: 'x', item_kode: 'atk', item_nama: 'Stapler', item_harga_satuan: 1 });
        assert.equal(row.label, 'atk — Stapler');
        assert.equal(row.item_nomor, '');
    });
});

describe('normalizeKodeItem', () => {
    it('huruf kecil, spasi dan tanda hubung menjadi garis bawah', () => {
        assert.equal(normalizeKodeItem('  ATK Stapler-Jumbo  '), 'atk_stapler_jumbo');
        assert.equal(normalizeKodeItem(null), '');
    });
});

describe('parseMdItemInput', () => {
    const dasar = { item_kode: 'atk-stapler', item_nama: ' Stapler jumbo ', item_satuan: 'unit', item_harga_satuan: 12500.456, item_spesifikasi: ' ' };
    it('menormalkan isian dan membulatkan harga', () => {
        const r = parseMdItemInput(dasar);
        assert.deepEqual(r, {
            item_kode: 'atk_stapler',
            item_nama: 'Stapler jumbo',
            item_spesifikasi: null,
            item_satuan: 'unit',
            item_harga_satuan: 12500.46,
            jenis_pengadaan_id: null,
        });
    });
    it('harga kosong dianggap 0', () => {
        assert.equal(parseMdItemInput({ ...dasar, item_harga_satuan: undefined }).item_harga_satuan, 0);
    });
    it('menolak kode, nama, satuan kosong dan harga negatif', () => {
        assert.throws(() => parseMdItemInput({ ...dasar, item_kode: ' ' }), /Kode item wajib/);
        assert.throws(() => parseMdItemInput({ ...dasar, item_nama: '' }), /Nama item wajib/);
        assert.throws(() => parseMdItemInput({ ...dasar, item_satuan: '' }), /Satuan wajib/);
        assert.throws(() => parseMdItemInput({ ...dasar, item_harga_satuan: -1 }), /Harga satuan tidak valid/);
        assert.throws(() => parseMdItemInput({ ...dasar, item_harga_satuan: 'abc' }), /Harga satuan tidak valid/);
    });
});
