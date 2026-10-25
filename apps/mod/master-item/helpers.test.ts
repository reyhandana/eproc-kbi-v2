import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    buildItemTree,
    descendantIds,
    filterItemRows,
    nextSiblingUrut,
    parentCreatesCycle,
    parseItemTipe,
    parseItemUrut,
    itemPicklistLabel,
    matchItemKeyword,
    stampItemTreeRows,
    compareJenisNama,
    withItemNomor,
    type ItemNodeRef,
} from './helpers.js';

/** Contoh pohon: 1 Barang / 1.1 / 1.1.1 dan 2 Jasa Konsultasi / 2.1. */
const SAMPLE: ItemNodeRef[] = [
    { item_id: 'a', parent_item_id: null, item_urut: 1, item_nama: 'Barang', item_kode: 'barang', jenis_pengadaan_id: 'jp-barang', jenis_pengadaan_nama: 'Barang' },
    { item_id: 'b', parent_item_id: 'a', item_urut: 1, item_nama: 'Barang Konstruksi', item_kode: 'barang_konstruksi', jenis_pengadaan_id: 'jp-barang', jenis_pengadaan_nama: 'Barang' },
    { item_id: 'c', parent_item_id: 'b', item_urut: 1, item_nama: 'Alat Berat', item_kode: 'alat_berat', jenis_pengadaan_id: 'jp-barang', jenis_pengadaan_nama: 'Barang', item_satuan: 'unit' },
    { item_id: 'd', parent_item_id: null, item_urut: 2, item_nama: 'Jasa Konsultasi', item_kode: 'jasa_konsultasi', jenis_pengadaan_id: 'jp-jasa', jenis_pengadaan_nama: 'Jasa Konsultansi' },
    { item_id: 'e', parent_item_id: 'd', item_urut: 1, item_nama: 'Studi Kelayakan', item_kode: 'studi', jenis_pengadaan_id: 'jp-jasa', jenis_pengadaan_nama: 'Jasa Konsultansi' },
];

describe('withItemNomor / buildItemTree', () => {
    it('menomori 1, 1.1, 1.1.1, 2, 2.1', () => {
        const numbered = withItemNomor(SAMPLE);
        const byId = Object.fromEntries(numbered.map((row) => [row.item_id, row.item_nomor]));
        assert.deepEqual(byId, { a: '1', b: '1.1', c: '1.1.1', d: '2', e: '2.1' });
        const tree = buildItemTree(numbered);
        assert.equal(tree[0].data.item_nama, 'Barang');
        assert.equal(tree[0].children[0].children[0].data.item_nomor, '1.1.1');
        assert.equal(tree[1].children[0].data.item_nomor, '2.1');
    });

    it('tidak menomori ulang cabang yang tersisa setelah filter', () => {
        const numbered = withItemNomor(SAMPLE);
        const onlyJasa = numbered.filter((row) => row.jenis_pengadaan_id === 'jp-jasa');
        const tree = buildItemTree(onlyJasa);
        assert.equal(tree[0].data.item_nomor, '2');
        assert.equal(tree[0].children[0].data.item_nomor, '2.1');
    });
});

describe('parentCreatesCycle', () => {
    it('menolak induk ke diri sendiri atau ke keturunan', () => {
        assert.equal(parentCreatesCycle(SAMPLE, 'a', 'a'), true);
        assert.equal(parentCreatesCycle(SAMPLE, 'a', 'c'), true);
        assert.equal(parentCreatesCycle(SAMPLE, 'c', 'a'), false);
        assert.equal(parentCreatesCycle(SAMPLE, null, 'a'), false);
        assert.equal(descendantIds(SAMPLE, 'a').has('c'), true);
        assert.equal(descendantIds(SAMPLE, 'c').size, 0);
    });
});

describe('filterItemRows', () => {
    it('kata kunci membawa leluhur dan nomor 1.1 mencakup cabangnya', () => {
        const numbered = withItemNomor(SAMPLE);
        const byName = filterItemRows(numbered, { keyword: 'alat berat' }).map((row) => row.item_id);
        assert.deepEqual(byName, ['a', 'b', 'c']);
        const byNomor = filterItemRows(numbered, { keyword: '1.1' }).map((row) => row.item_id);
        assert.deepEqual(byNomor, ['a', 'b', 'c']);
    });

    it('filter jenis tetap menyertakan leluhur bernomor asli', () => {
        const numbered = withItemNomor(SAMPLE);
        const jasa = filterItemRows(numbered, { jenisId: 'jp-jasa' });
        assert.deepEqual(jasa.map((row) => row.item_nomor), ['2', '2.1']);
    });
});

describe('parseItemTipe / parseItemUrut / nextSiblingUrut', () => {
    it('menormalkan tipe dan urutan', () => {
        assert.equal(parseItemTipe(''), 'item');
        assert.equal(parseItemTipe('Kategori'), 'kelompok');
        assert.equal(parseItemUrut(''), null);
        assert.equal(parseItemUrut(3), 3);
        assert.throws(() => parseItemTipe('lain'), /kelompok atau item/);
        assert.throws(() => parseItemUrut(-1), /Urutan tidak valid/);
    });

    it('urut berikutnya di belakang saudara', () => {
        assert.equal(nextSiblingUrut(SAMPLE, null), 3);
        assert.equal(nextSiblingUrut(SAMPLE, 'a'), 2);
        assert.equal(nextSiblingUrut(SAMPLE, 'tidak-ada'), 1);
    });
});

describe('nomor menurut jenis pengadaan', () => {
    it('akar memakai awalan jenis, tanpa menyimpan jenis sebagai item', () => {
        const jenis = [
            { jenis_pengadaan_id: 'jp-barang', jenis_pengadaan_nama: 'Barang' },
            { jenis_pengadaan_id: 'jp-konstruksi', jenis_pengadaan_nama: 'Pekerjaan Konstruksi' },
            { jenis_pengadaan_id: 'jp-jasa', jenis_pengadaan_nama: 'Jasa Lainnya' },
            { jenis_pengadaan_id: 'jp-konsul', jenis_pengadaan_nama: 'Jasa Konsultansi' },
        ];
        assert.ok(compareJenisNama('Barang', 'Jasa Konsultansi') < 0);
        const rows = [
            { item_id: 'a', parent_item_id: null, item_urut: 1, item_nama: 'Peralatan TI', item_kode: 'ti', jenis_pengadaan_id: 'jp-barang' },
            { item_id: 'c', parent_item_id: 'a', item_urut: 1, item_nama: 'PC desktop', item_kode: 'pc', jenis_pengadaan_id: 'jp-barang' },
            { item_id: 's', parent_item_id: null, item_urut: 1, item_nama: 'Pekerjaan sipil', item_kode: 'sipil', jenis_pengadaan_id: 'jp-konstruksi' },
        ];
        const numbered = withItemNomor(rows, jenis);
        const byId = Object.fromEntries(numbered.map((row) => [row.item_id, row.item_nomor]));
        assert.equal(byId.a, '1.1');
        assert.equal(byId.c, '1.1.1');
        assert.equal(byId.s, '2.1');
    });
});

describe('stampItemTreeRows', () => {
    it('nomor stabil, jalur leluhur, dan label picklist', () => {
        const stamped = stampItemTreeRows(SAMPLE.filter((row) => row.item_id === 'c'), SAMPLE);
        assert.equal(stamped[0].item_nomor, '1.1.1');
        assert.equal(stamped[0].item_jalur, 'Barang › Barang Konstruksi');
        assert.equal(itemPicklistLabel(stamped[0]), '1.1.1 Alat Berat');
        assert.equal(matchItemKeyword(stamped[0], '1.1'), true);
        assert.equal(matchItemKeyword(stamped[0], '1.10'), false);
        assert.equal(matchItemKeyword(stamped[0], 'konstruksi'), true);
    });
});
