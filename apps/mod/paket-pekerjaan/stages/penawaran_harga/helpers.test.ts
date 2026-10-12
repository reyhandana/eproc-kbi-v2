import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SPH_MSG, evaluasiPengiriman, type KirimInput } from './helpers.js';

/** Dasar input yang boleh kirim; tiap tes mengubah satu hal. */
function dasar(over: Partial<KirimInput> = {}): KirimInput {
    return {
        rondeStatus: 'ongoing',
        mulai: '2026-10-01T00:00:00Z',
        selesai: '2026-10-10T00:00:00Z',
        pesertaStatus: 'included',
        wajibDokumen: true,
        wajibHarga: true,
        harga: 1000,
        jumlahDokumen: 1,
        ceilingAktif: false,
        hargaTerendahSebelumnya: null,
        perbaikanAktif: false,
        hargaSayaSebelumnya: null,
        now: new Date('2026-10-05T00:00:00Z'),
        ...over,
    };
}

describe('evaluasiPengiriman', () => {
    it('lolos pada kondisi normal', () => {
        assert.equal(evaluasiPengiriman(dasar()), null);
    });
    it('menolak bukan peserta, ronde tidak berjalan, di luar jendela', () => {
        assert.equal(evaluasiPengiriman(dasar({ pesertaStatus: null })), SPH_MSG.BUKAN_PESERTA);
        assert.equal(evaluasiPengiriman(dasar({ pesertaStatus: 'excluded' })), SPH_MSG.BUKAN_PESERTA);
        assert.equal(evaluasiPengiriman(dasar({ rondeStatus: 'closed' })), SPH_MSG.RONDE_TUTUP);
        assert.equal(evaluasiPengiriman(dasar({ now: new Date('2026-09-30T00:00:00Z') })), SPH_MSG.DI_LUAR_JENDELA);
        assert.equal(evaluasiPengiriman(dasar({ now: new Date('2026-10-11T00:00:00Z') })), SPH_MSG.DI_LUAR_JENDELA);
    });
    it('jendela terbuka bila mulai/selesai kosong', () => {
        assert.equal(evaluasiPengiriman(dasar({ mulai: null, selesai: null })), null);
    });
    it('wajib dokumen dan harga', () => {
        assert.equal(evaluasiPengiriman(dasar({ jumlahDokumen: 0 })), SPH_MSG.WAJIB_DOKUMEN);
        assert.equal(evaluasiPengiriman(dasar({ harga: null })), SPH_MSG.WAJIB_HARGA);
        assert.equal(evaluasiPengiriman(dasar({ wajibDokumen: false, jumlahDokumen: 0 })), null);
    });
    it('ceiling dan perbaikan harga', () => {
        assert.match(String(evaluasiPengiriman(dasar({ ceilingAktif: true, hargaTerendahSebelumnya: 900 }))), /ceiling/i);
        assert.equal(evaluasiPengiriman(dasar({ ceilingAktif: true, hargaTerendahSebelumnya: 1000 })), null);
        assert.match(String(evaluasiPengiriman(dasar({ perbaikanAktif: true, hargaSayaSebelumnya: 1000 }))), /lebih rendah/i);
        assert.equal(evaluasiPengiriman(dasar({ perbaikanAktif: true, hargaSayaSebelumnya: 1200 })), null);
    });
});
