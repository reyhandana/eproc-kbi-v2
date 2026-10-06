import assert from 'node:assert/strict';
import test from 'node:test';
import { bisaDiubah, hematan, parseNegoDetail, selisihRincian } from './eprocNegosiasiHelpers.js';

test('bisaDiubah: terkunci saat pending_ba atau approved', () => {
    assert.equal(bisaDiubah('draft'), true);
    assert.equal(bisaDiubah(undefined), true);
    assert.equal(bisaDiubah('pending_ba'), false);
    assert.equal(bisaDiubah('approved'), false);
    assert.equal(bisaDiubah('rejected'), true);
});

test('hematan: selisih dan persen', () => {
    assert.deepEqual(hematan(100000, 90000), { selisih: 10000, persen: 10 });
    assert.deepEqual(hematan(100000, 110000), { selisih: -10000, persen: -10 });
    assert.equal(hematan(null, 1), null);
    assert.equal(hematan(0, 1), null);
});

test('selisihRincian: toleransi Rp 1', () => {
    assert.deepEqual(selisihRincian(1000, 1000.5), { sesuai: true, selisih: -0.5 });
    assert.equal(selisihRincian(1000, 900).sesuai, false);
    assert.deepEqual(selisihRincian(5, null), { sesuai: false, selisih: null });
});

test('parseNegoDetail: harga akhir wajib kecuali tidak hadir', () => {
    assert.throws(() => parseNegoDetail({}));
    assert.doesNotThrow(() => parseNegoDetail({ negosiasi_status: 'tidak_hadir' }));
    const d = parseNegoDetail({ negosiasi_harga_akhir: '95000', negosiasi_status: 'lanjut', pajak_tipe: '3', kontrak_harga_satuan: '1', jangka_waktu_tipe: 'ikatan_jangka', ikatan_jangka_waktu: '12.7', ikatan_jangka_satuan: 'bulan', jangka_waktu_hari_tipe: 'kerja', garansi_tipe: '  Garansi pabrik ' });
    assert.equal(d.negosiasi_harga_akhir, 95000);
    assert.equal(d.pajak_tipe, 3);
    assert.equal(d.kontrak_harga_satuan, true);
    assert.equal(d.ikatan_jangka_waktu, 12);
    assert.equal(d.garansi_tipe, 'Garansi pabrik');
    assert.equal(d.lingkup_pekerjaan, null);
});

test('parseNegoDetail: menolak nilai tidak valid', () => {
    assert.throws(() => parseNegoDetail({ negosiasi_harga_akhir: -1 }));
    assert.throws(() => parseNegoDetail({ negosiasi_harga_akhir: 1, pajak_tipe: 9 }));
    assert.throws(() => parseNegoDetail({ negosiasi_harga_akhir: 1, negosiasi_status: 'aneh' }));
    assert.throws(() => parseNegoDetail({ negosiasi_harga_akhir: 1, jangka_waktu_tipe: 'x' }));
    assert.throws(() => parseNegoDetail({ negosiasi_harga_akhir: 1, negosiasi_tanggal_ba: 'bukan tanggal' }));
});
