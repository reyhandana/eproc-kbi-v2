import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SPH_MSG, evaluasiPengiriman, parseSphStatus, resolveSphSort, statusTahapSph } from './eprocPenawaranHelpers.js';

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
