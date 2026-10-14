import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SPH_MSG, angkaIndo, evaluasiPengiriman, parseCsvRincian, parseSphStatus, parseTabelRincian, resolveSphSort, statusTahapSph } from './eprocPenawaranHelpers.js';

/** Bahan pengiriman yang lolos semua aturan (diubah per kasus). */
const OK = {
    rondeStatus: 'ongoing',
    mulai: null,
    selesai: null,
    pesertaStatus: 'included',
    wajibDokumen: true,
    wajibHarga: true,
    harga: 1000,
    jumlahDokumen: 1,
    ceilingAktif: false,
    hargaTerendahSebelumnya: null,
    perbaikanAktif: false,
    hargaSayaSebelumnya: null,
    now: new Date('2026-10-14T10:00:00Z'),
};

describe('evaluasiPengiriman', () => {
    it('lolos bila semua aturan terpenuhi', () => {
        assert.equal(evaluasiPengiriman(OK), null);
    });
    it('menolak bukan peserta, ronde tutup, di luar jendela', () => {
        assert.equal(evaluasiPengiriman({ ...OK, pesertaStatus: null }), SPH_MSG.BUKAN_PESERTA);
        assert.equal(evaluasiPengiriman({ ...OK, rondeStatus: 'closed' }), SPH_MSG.RONDE_TUTUP);
        assert.equal(evaluasiPengiriman({ ...OK, selesai: '2026-10-01T00:00:00Z' }), SPH_MSG.DI_LUAR_JENDELA);
    });
    it('menolak dokumen/harga wajib yang kosong', () => {
        assert.equal(evaluasiPengiriman({ ...OK, jumlahDokumen: 0 }), SPH_MSG.WAJIB_DOKUMEN);
        assert.equal(evaluasiPengiriman({ ...OK, harga: null }), SPH_MSG.WAJIB_HARGA);
    });
    it('ceiling dan perbaikan harga ditegakkan', () => {
        assert.ok(evaluasiPengiriman({ ...OK, ceilingAktif: true, hargaTerendahSebelumnya: 900 }));
        assert.ok(evaluasiPengiriman({ ...OK, perbaikanAktif: true, hargaSayaSebelumnya: 1000 }));
        assert.equal(evaluasiPengiriman({ ...OK, perbaikanAktif: true, hargaSayaSebelumnya: 1200 }), null);
    });
});

describe('parseSphStatus / resolveSphSort / statusTahapSph', () => {
    it('filter status', () => {
        assert.equal(parseSphStatus(''), '');
        assert.equal(parseSphStatus('SELESAI'), 'selesai');
        assert.throws(() => parseSphStatus('x'));
    });
    it('urut whitelist', () => {
        assert.deepEqual(resolveSphSort('masuk', 'desc'), { column: 'penyedia_masuk', dir: 'desc' });
        assert.equal(resolveSphSort('drop table', 'asc'), null);
    });
    it('status tahap dari hitungan', () => {
        assert.equal(statusTahapSph(0, 0), 'belum');
        assert.equal(statusTahapSph(3, 1), 'diperiksa');
        assert.equal(statusTahapSph(3, 3), 'selesai');
    });
});

describe('angkaIndo', () => {
    it('angka murni dan teks format Indonesia/internasional', () => {
        assert.equal(angkaIndo(12.5), 12.5);
        assert.equal(angkaIndo('1.250.000,50'), 1250000.5);
        assert.equal(angkaIndo('1,250,000.50'), 1250000.5);
        assert.equal(angkaIndo('Rp 1.000'), 1000);
        assert.equal(angkaIndo('2,5'), 2.5);
        assert.equal(angkaIndo('1,000'), 1000);
        assert.equal(angkaIndo(''), null);
        assert.equal(angkaIndo('abc'), null);
        assert.equal(angkaIndo(null), null);
    });
});

describe('parseTabelRincian', () => {
    it('mencari baris judul, memetakan kolom, melewati baris kosong', () => {
        const rows = [
            ['Template rincian harga'],
            ['No', 'Nama Item', 'Spesifikasi', 'Qty', 'Satuan', 'Harga Satuan'],
            [1, 'Kursi', 'Kayu jati', 10, 'unit', '1.500.000'],
            ['', '', '', '', '', ''],
            [2, 'Meja', '', '5', 'unit', 2000000],
        ];
        const out = parseTabelRincian(rows);
        assert.equal(out.length, 2);
        assert.deepEqual(out[0], { nama: 'Kursi', spesifikasi: 'Kayu jati', qty: 10, satuan: 'unit', harga_satuan: 1500000 });
        assert.equal(out[1]!.qty, 5);
        assert.equal(out[1]!.harga_satuan, 2000000);
    });
    it('tanpa kolom Nama atau tanpa data ditolak', () => {
        assert.throws(() => parseTabelRincian([['A', 'B'], [1, 2]]));
        assert.throws(() => parseTabelRincian([['Nama', 'Qty']]));
    });
    it('lebih dari 500 baris ditolak', () => {
        const rows: unknown[][] = [['Nama', 'Qty']];
        for (let i = 0; i < 501; i++) rows.push([`item ${i}`, 1]);
        assert.throws(() => parseTabelRincian(rows));
    });
});

describe('parseCsvRincian', () => {
    it('koma/titik koma, kutip ganda, BOM', () => {
        const a = parseCsvRincian('\uFEFFNama,Qty,Satuan\n"Kursi, jati",10,unit\n');
        assert.deepEqual(a[1], ['Kursi, jati', '10', 'unit']);
        const b = parseCsvRincian('Nama;Qty\r\nMeja;5');
        assert.deepEqual(b[1], ['Meja', '5']);
    });
});
