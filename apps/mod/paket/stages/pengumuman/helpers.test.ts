import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    PENGUMUMAN_MSG,
    bisaDitarik,
    bisaDiterbitkan,
    bisaDiubah,
    cekKelengkapan,
    formatPengumumanNomor,
    parsePengumuman,
    persenKelengkapan,
    validatePeriode,
} from './helpers.js';

describe('formatPengumumanNomor', () => {
    it('PENG-{tahun}-{urut 4 digit}', () => {
        assert.equal(formatPengumumanNomor(2026, 1), 'PENG-2026-0001');
        assert.equal(formatPengumumanNomor(2026, 123), 'PENG-2026-0123');
    });
});

describe('aturan status', () => {
    it('ubah/terbit hanya saat draf atau ditarik', () => {
        assert.equal(bisaDiubah('draf'), true);
        assert.equal(bisaDiubah('ditarik'), true);
        assert.equal(bisaDiubah('diterbitkan'), false);
        assert.equal(bisaDiterbitkan('ditarik'), true);
        assert.equal(bisaDiterbitkan('diterbitkan'), false);
    });
    it('tarik hanya saat diterbitkan', () => {
        assert.equal(bisaDitarik('diterbitkan'), true);
        assert.equal(bisaDitarik('draf'), false);
        assert.equal(bisaDitarik('ditarik'), false);
    });
});

describe('validatePeriode', () => {
    it('batas akhir tidak boleh lebih awal dari mulai', () => {
        assert.throws(() => validatePeriode(new Date('2026-10-10'), new Date('2026-10-01')), new RegExp(PENGUMUMAN_MSG.PERIODE_TERBALIK));
        assert.doesNotThrow(() => validatePeriode(new Date('2026-10-01'), new Date('2026-10-10')));
        assert.doesNotThrow(() => validatePeriode(null, new Date('2026-10-10')));
    });
});

describe('parsePengumuman', () => {
    it('draf boleh belum lengkap dan teks kosong menjadi null', () => {
        const v = parsePengumuman({ judul: '  ', uraian: '' });
        assert.equal(v.pengumuman_judul, null);
        assert.equal(v.pengumuman_mulai, null);
    });
    it('menolak waktu dan email tidak valid', () => {
        assert.throws(() => parsePengumuman({ mulai: 'bukan-tanggal' }), new RegExp(PENGUMUMAN_MSG.WAKTU_INVALID));
        assert.throws(() => parsePengumuman({ kontak_email: 'salah' }), new RegExp(PENGUMUMAN_MSG.EMAIL_INVALID));
    });
    it('menolak periode terbalik', () => {
        assert.throws(() => parsePengumuman({ mulai: '2026-10-10', batas_akhir: '2026-10-01' }), new RegExp(PENGUMUMAN_MSG.PERIODE_TERBALIK));
    });
    it('menormalkan isian valid', () => {
        const v = parsePengumuman({ judul: ' Pengadaan ATK ', uraian: 'Uraian', mulai: '2026-10-01', batas_akhir: '2026-10-10', kontak_email: 'a@b.co' });
        assert.equal(v.pengumuman_judul, 'Pengadaan ATK');
        assert.equal(v.pengumuman_kontak_email, 'a@b.co');
        assert.ok(v.pengumuman_mulai instanceof Date);
    });
});

describe('cekKelengkapan', () => {
    it('isian wajib kosong memblokir terbit', () => {
        const k = cekKelengkapan({ jumlah_persyaratan: 0, jumlah_dokumen_publik: 0 });
        assert.equal(k.wajib.length, 4);
        assert.equal(k.peringatan.length, 2);
    });
    it('lengkap: tanpa wajib; persyaratan/dokumen kosong hanya peringatan', () => {
        const k = cekKelengkapan({ judul: 'J', uraian: 'U', mulai: '2026-10-01', batas_akhir: '2026-10-10', jumlah_persyaratan: 0, jumlah_dokumen_publik: 1 });
        assert.deepEqual(k.wajib, []);
        assert.equal(k.peringatan.length, 1);
    });
    it('periode terbalik wajib diperbaiki', () => {
        const k = cekKelengkapan({ judul: 'J', uraian: 'U', mulai: '2026-10-10', batas_akhir: '2026-10-01', jumlah_persyaratan: 1, jumlah_dokumen_publik: 1 });
        assert.deepEqual(k.wajib, [PENGUMUMAN_MSG.PERIODE_TERBALIK]);
    });
});

describe('persenKelengkapan', () => {
    it('menghitung persen dari enam butir', () => {
        assert.equal(persenKelengkapan({ jumlah_persyaratan: 0, jumlah_dokumen_publik: 0 }), 0);
        assert.equal(persenKelengkapan({ judul: 'J', uraian: 'U', mulai: 'x', batas_akhir: 'y', kontak: 'k', jumlah_persyaratan: 1, jumlah_dokumen_publik: 1 }), 100);
        assert.equal(persenKelengkapan({ judul: 'J', uraian: 'U', mulai: 'x', jumlah_persyaratan: 1, jumlah_dokumen_publik: 0 }), 50);
    });
});
