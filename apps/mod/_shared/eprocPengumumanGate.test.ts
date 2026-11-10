import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    GATE_MSG,
    alasanDaftar,
    alasanUbahSaklar,
    blokTampil,
    closeBlockers,
    evaluasiPeriode,
    pakaiPublikasiEfektif,
    pernahDiterbitkan,
} from './eprocPengumumanGate.js';

const now = new Date('2026-11-10T08:00:00Z');
const mulai = new Date('2026-11-01T00:00:00Z');
const batas = new Date('2026-11-20T00:00:00Z');

/** Dasar tender yang sedang menerima pendaftaran. */
function daftar(over: Partial<Parameters<typeof alasanDaftar>[0]> = {}) {
    return alasanDaftar({
        metodeKode: 'tender',
        pakaiPublikasi: true,
        pengumumanStatus: 'diterbitkan',
        pendaftaranMulai: mulai,
        pendaftaranBatas: batas,
        undanganTerkirim: false,
        tahapStatus: 'ongoing',
        now,
        ...over,
    });
}

describe('pakaiPublikasiEfektif', () => {
    it('tender selalu menyala', () => {
        assert.equal(pakaiPublikasiEfektif('tender', false), true);
    });
    it('metode lain mengikuti klien', () => {
        assert.equal(pakaiPublikasiEfektif('tender-terbatas', false), false);
        assert.equal(pakaiPublikasiEfektif('penunjukan-langsung', true), true);
        assert.equal(pakaiPublikasiEfektif('pengadaan-langsung', false), false);
    });
});

describe('blokTampil', () => {
    it('tender hanya publikasi dan pendaftaran', () => {
        assert.deepEqual(blokTampil('tender', true), { publikasi: true, undangan: false, pendaftaran: true });
    });
    it('bukan tender selalu undangan; publikasi ikut saklar', () => {
        assert.deepEqual(blokTampil('pengadaan-langsung', false), { publikasi: false, undangan: true, pendaftaran: true });
        assert.deepEqual(blokTampil('tender-terbatas', true), { publikasi: true, undangan: true, pendaftaran: true });
    });
});

describe('evaluasiPeriode', () => {
    it('keduanya kosong lolos', () => {
        assert.deepEqual(evaluasiPeriode(null, null), { ok: true, alasan: null });
    });
    it('salah satu ditolak', () => {
        assert.equal(evaluasiPeriode(mulai, null).alasan, GATE_MSG.PERIODE_SETENGAH);
        assert.equal(evaluasiPeriode(null, batas).alasan, GATE_MSG.PERIODE_SETENGAH);
    });
    it('batas harus setelah mulai', () => {
        assert.equal(evaluasiPeriode(batas, mulai).alasan, GATE_MSG.PERIODE_URUT);
        assert.equal(evaluasiPeriode(mulai, mulai).alasan, GATE_MSG.PERIODE_URUT);
    });
});

describe('pernahDiterbitkan', () => {
    it('mengenali status dan cap waktu', () => {
        assert.equal(pernahDiterbitkan('diterbitkan', null), true);
        assert.equal(pernahDiterbitkan('ditarik', null), true);
        assert.equal(pernahDiterbitkan('draf', '2026-11-01'), true);
        assert.equal(pernahDiterbitkan('draf', null), false);
    });
});

describe('alasanUbahSaklar', () => {
    it('tender tidak bisa dimatikan', () => {
        assert.equal(
            alasanUbahSaklar({
                metodeKode: 'tender',
                nilaiLama: true,
                nilaiBaru: false,
                tahapStatus: 'pending',
                pengumumanStatus: null,
                diterbitkanPada: null,
            }),
            GATE_MSG.SAKLAR_TERKUNCI,
        );
    });
    it('menolak mematikan setelah pernah terbit', () => {
        assert.equal(
            alasanUbahSaklar({
                metodeKode: 'tender-terbatas',
                nilaiLama: true,
                nilaiBaru: false,
                tahapStatus: 'ongoing',
                pengumumanStatus: 'ditarik',
                diterbitkanPada: null,
            }),
            GATE_MSG.SAKLAR_TERKUNCI,
        );
    });
    it('menolak menyalakan bila tahap sudah selesai', () => {
        assert.equal(
            alasanUbahSaklar({
                metodeKode: 'penunjukan-langsung',
                nilaiLama: false,
                nilaiBaru: true,
                tahapStatus: 'closed',
                pengumumanStatus: null,
                diterbitkanPada: null,
            }),
            GATE_MSG.TAHAP_SELESAI,
        );
    });
    it('boleh menyalakan saat tahap berjalan dan belum pernah terbit', () => {
        assert.equal(
            alasanUbahSaklar({
                metodeKode: 'penunjukan-langsung',
                nilaiLama: false,
                nilaiBaru: true,
                tahapStatus: 'ongoing',
                pengumumanStatus: 'draf',
                diterbitkanPada: null,
            }),
            null,
        );
    });
});

describe('alasanDaftar', () => {
    it('tender boleh di dalam periode bila sudah terbit', () => {
        assert.equal(daftar(), null);
    });
    it('menolak tahap, periode, dan publikasi', () => {
        assert.equal(daftar({ tahapStatus: 'pending' }), GATE_MSG.TAHAP_BELUM);
        assert.equal(daftar({ pendaftaranMulai: null, pendaftaranBatas: null }), GATE_MSG.PERIODE_KOSONG);
        assert.equal(daftar({ now: new Date('2026-10-01T00:00:00Z') }), GATE_MSG.PERIODE_BELUM);
        assert.equal(daftar({ now: new Date('2026-11-21T00:00:00Z') }), GATE_MSG.PERIODE_LEWAT);
        assert.equal(daftar({ pengumumanStatus: 'draf' }), GATE_MSG.PENGUMUMAN_BELUM);
    });
    it('batas akhir inklusif', () => {
        assert.equal(daftar({ now: batas }), null);
    });
    it('bukan tender butuh undangan terkirim; publikasi mati tidak butuh terbit', () => {
        assert.equal(
            daftar({
                metodeKode: 'pengadaan-langsung',
                pakaiPublikasi: false,
                pengumumanStatus: null,
                undanganTerkirim: true,
            }),
            null,
        );
        assert.equal(
            daftar({
                metodeKode: 'tender-terbatas',
                pakaiPublikasi: false,
                pengumumanStatus: null,
                undanganTerkirim: false,
            }),
            GATE_MSG.UNDANGAN_BELUM,
        );
    });
    it('bukan tender dengan publikasi nyala butuh terbit dan undangan', () => {
        assert.equal(
            daftar({
                metodeKode: 'penunjukan-langsung',
                pakaiPublikasi: true,
                pengumumanStatus: 'draf',
                undanganTerkirim: true,
            }),
            GATE_MSG.PENGUMUMAN_BELUM,
        );
        assert.equal(
            daftar({
                metodeKode: 'penunjukan-langsung',
                pakaiPublikasi: true,
                pengumumanStatus: 'diterbitkan',
                undanganTerkirim: true,
            }),
            null,
        );
    });
});

describe('closeBlockers', () => {
    it('tender tertutup bila periode lengkap dan sudah terbit', () => {
        assert.deepEqual(
            closeBlockers({
                metodeKode: 'tender',
                pakaiPublikasi: true,
                pengumumanStatus: 'diterbitkan',
                pendaftaranMulai: mulai,
                pendaftaranBatas: batas,
                adaUndanganTerkirim: false,
            }),
            [],
        );
    });
    it('menolak periode kosong, belum terbit, dan tanpa undangan', () => {
        assert.deepEqual(
            closeBlockers({
                metodeKode: 'tender',
                pakaiPublikasi: true,
                pengumumanStatus: 'diterbitkan',
                pendaftaranMulai: null,
                pendaftaranBatas: null,
                adaUndanganTerkirim: false,
            }),
            [GATE_MSG.PERIODE_KOSONG],
        );
        assert.ok(
            closeBlockers({
                metodeKode: 'tender-terbatas',
                pakaiPublikasi: true,
                pengumumanStatus: 'draf',
                pendaftaranMulai: mulai,
                pendaftaranBatas: batas,
                adaUndanganTerkirim: false,
            }).includes(GATE_MSG.PENGUMUMAN_BELUM),
        );
        assert.ok(
            closeBlockers({
                metodeKode: 'pengadaan-langsung',
                pakaiPublikasi: false,
                pengumumanStatus: null,
                pendaftaranMulai: mulai,
                pendaftaranBatas: batas,
                adaUndanganTerkirim: false,
            }).includes(GATE_MSG.UNDANGAN_BELUM),
        );
    });
    it('lolos tanpa pendaftar meski periode masih berjalan', () => {
        assert.deepEqual(
            closeBlockers({
                metodeKode: 'penunjukan-langsung',
                pakaiPublikasi: false,
                pengumumanStatus: null,
                pendaftaranMulai: mulai,
                pendaftaranBatas: batas,
                adaUndanganTerkirim: true,
            }),
            [],
        );
    });
});
