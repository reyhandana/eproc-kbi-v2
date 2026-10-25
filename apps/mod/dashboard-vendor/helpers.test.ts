import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { bucketKlasifikasi, insightPopulasi, parsePopulasiFilter, persenKartu, predikatSkor } from './helpers.js';

describe('predikat dan klasifikasi', () => {
    it('memetakan skor ke predikat', () => {
        assert.equal(predikatSkor(90), 'Sangat Baik');
        assert.equal(predikatSkor(71), 'Baik');
        assert.equal(predikatSkor(61), 'Cukup');
        assert.equal(predikatSkor(40), 'Perlu Perbaikan');
        assert.equal(predikatSkor(null), null);
    });

    it('mengelompokkan klasifikasi usaha', () => {
        assert.equal(bucketKlasifikasi('Usaha Mikro'), 'Kecil');
        assert.equal(bucketKlasifikasi('Kecil'), 'Kecil');
        assert.equal(bucketKlasifikasi('Menengah'), 'Menengah');
        assert.equal(bucketKlasifikasi('Besar'), 'Besar');
        assert.equal(bucketKlasifikasi(''), 'Lainnya');
        assert.equal(bucketKlasifikasi('lain'), 'Lainnya');
    });
});

describe('filter dan insight', () => {
    it('membuang status yang tidak dikenal', () => {
        const f = parsePopulasiFilter({ status: 'hapus', tipe: 'badan', tahun: 2026 });
        assert.equal(f.status, '');
        assert.equal(f.tipe, 'badan');
        assert.equal(f.tahun, 2026);
    });

    it('persen kosong bila total nol', () => {
        assert.equal(persenKartu(1, 0), null);
        assert.equal(persenKartu(1, 4), 25);
    });

    it('menyusun kalimat tanpa istilah tabel', () => {
        const teks = insightPopulasi({
            total: 10,
            terverifikasi: 4,
            dalamVerifikasi: 3,
            blacklist: 1,
            klasifikasiTerbanyak: null,
            provinsiTerbanyak: null,
        }).join(' ');
        assert.match(teks, /terverifikasi/);
        assert.equal(teks.includes('vendor_status'), false);
    });
});
