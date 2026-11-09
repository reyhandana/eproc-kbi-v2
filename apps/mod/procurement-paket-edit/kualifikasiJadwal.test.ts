import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { indexSisipKualifikasi, inferJenisKualifikasi, isKualKode } from './kualifikasiJadwal.js';

/** Alur tender tanpa kualifikasi, sesuai pemetaan sebelum skrip 486. */
const TENDER = [
    { tahap_kode: 'pengumuman' },
    { tahap_kode: 'aanwijzing' },
    { tahap_kode: 'bidding' },
    { tahap_kode: 'evaluasi' },
    { tahap_kode: 'klarifikasi_negosiasi' },
];

describe('isKualKode', () => {
    it('mengenali katalog dan alias lama', () => {
        assert.equal(isKualKode('kualifikasi'), true);
        assert.equal(isKualKode('prakualifikasi'), true);
        assert.equal(isKualKode('pascakualifikasi'), true);
        assert.equal(isKualKode('evaluasi'), false);
    });
});

describe('inferJenisKualifikasi', () => {
    it('bawaan pra bila belum ada baris kualifikasi', () => {
        assert.equal(inferJenisKualifikasi(TENDER), 'pra');
    });
    it('pra bila kualifikasi berada setelah pengumuman', () => {
        const rows = [
            { tahap_kode: 'pengumuman' },
            { tahap_kode: 'kualifikasi' },
            { tahap_kode: 'aanwijzing' },
            { tahap_kode: 'evaluasi' },
        ];
        assert.equal(inferJenisKualifikasi(rows), 'pra');
    });
    it('pasca bila kualifikasi berada setelah evaluasi', () => {
        const rows = [
            { tahap_kode: 'pengumuman' },
            { tahap_kode: 'evaluasi' },
            { tahap_kode: 'kualifikasi' },
            { tahap_kode: 'klarifikasi_negosiasi' },
        ];
        assert.equal(inferJenisKualifikasi(rows), 'pasca');
    });
});

describe('indexSisipKualifikasi', () => {
    it('pra disisipkan setelah pengumuman', () => {
        assert.equal(indexSisipKualifikasi(TENDER, 'pra'), 1);
    });
    it('pasca disisipkan setelah evaluasi', () => {
        assert.equal(indexSisipKualifikasi(TENDER, 'pasca'), 4);
    });
});
