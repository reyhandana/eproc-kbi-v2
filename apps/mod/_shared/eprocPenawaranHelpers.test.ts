import assert from 'node:assert/strict';
import test from 'node:test';
import {
    bolehLengkap,
    cekSelisih,
    hitungSubtotal,
    maskTersegel,
    parseHarga,
    parseRincian,
    parseTkdn,
    persenDariHps,
    requireAlasanDokumen,
    requireAlasanKeputusan,
    resolveSphSort,
    statusTahapSph,
    totalRincian,
} from './eprocPenawaranHelpers.js';

test('persenDariHps: 2 desimal, null bila tidak dapat dihitung', () => {
    assert.equal(persenDariHps(95_000_000, 100_000_000), 95);
    assert.equal(persenDariHps(33, 99), 33.33);
    assert.equal(persenDariHps(null, 100), null);
    assert.equal(persenDariHps(10, 0), null);
});

test('hitungSubtotal dan totalRincian', () => {
    assert.equal(hitungSubtotal(3, 1250.5), 3751.5);
    assert.equal(totalRincian([{ subtotal: '10.10' }, { subtotal: 5.2 }]), 15.3);
});

test('parseRincian: normalisasi, hitung subtotal, tolak data tidak valid', () => {
    const rows = parseRincian([{ nama: ' Kursi ', qty: 2, harga_satuan: 500 }, { nama: 'Meja', qty: 1, harga_satuan: 1000, wilayah: 'Jakarta', paket_item_id: 'x' }]);
    assert.equal(rows[0]!.nama, 'Kursi');
    assert.equal(rows[0]!.subtotal, 1000);
    assert.equal(rows[1]!.urutan, 2);
    assert.equal(rows[1]!.paket_item_id, 'x');
    assert.deepEqual(parseRincian(undefined), []);
    assert.throws(() => parseRincian([{ nama: '', qty: 1, harga_satuan: 1 }]));
    assert.throws(() => parseRincian([{ nama: 'A', qty: -1, harga_satuan: 1 }]));
    assert.throws(() => parseRincian(new Array(501).fill({ nama: 'A', qty: 1, harga_satuan: 1 })));
});

test('cekSelisih: toleransi Rp 1', () => {
    assert.deepEqual(cekSelisih(1000, 1000.5), { sesuai: true, selisih: -0.5 });
    assert.equal(cekSelisih(1000, 900).sesuai, false);
    assert.deepEqual(cekSelisih(1000, null), { sesuai: false, selisih: null });
});

test('parseHarga / parseTkdn', () => {
    assert.equal(parseHarga(''), null);
    assert.equal(parseHarga('100'), 100);
    assert.throws(() => parseHarga(-1));
    assert.equal(parseTkdn(40), 40);
    assert.throws(() => parseTkdn(101));
});

test('statusTahapSph', () => {
    assert.equal(statusTahapSph(0, 0), 'belum');
    assert.equal(statusTahapSph(3, 1), 'diperiksa');
    assert.equal(statusTahapSph(2, 2), 'selesai');
});

test('alasan wajib untuk revisi/tolak dan dokumen ditolak', () => {
    assert.throws(() => requireAlasanKeputusan('revisi', ' '));
    assert.throws(() => requireAlasanKeputusan('tidak_lengkap', ''));
    assert.doesNotThrow(() => requireAlasanKeputusan('lengkap', ''));
    assert.throws(() => requireAlasanDokumen('ditolak', ''));
    assert.doesNotThrow(() => requireAlasanDokumen('terverifikasi', ''));
});

test('bolehLengkap: harga terisi dan semua dokumen terverifikasi', () => {
    assert.equal(bolehLengkap(['terverifikasi'], 100).ok, true);
    assert.equal(bolehLengkap([], 100).ok, true);
    assert.equal(bolehLengkap(['terverifikasi', 'menunggu'], 100).ok, false);
    assert.equal(bolehLengkap(['terverifikasi'], null).ok, false);
});

test('maskTersegel: harga & TKDN disembunyikan bila tersegel', () => {
    const sealed = maskTersegel({ harga: 1, tkdn: 2, persen_hps: 3, x: 'a' }, true);
    assert.deepEqual([sealed.harga, sealed.tkdn, sealed.persen_hps, sealed.terbuka, sealed.x], [null, null, null, false, 'a']);
    assert.equal(maskTersegel({ harga: 1 }, false).harga, 1);
});

test('resolveSphSort: whitelist', () => {
    assert.deepEqual(resolveSphSort('HPS', 'desc'), { column: 'paket_hps', dir: 'desc' });
    assert.equal(resolveSphSort('1; drop', 'asc'), null);
});
