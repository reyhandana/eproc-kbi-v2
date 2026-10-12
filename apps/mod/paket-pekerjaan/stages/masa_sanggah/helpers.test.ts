import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SG_MSG, bisaDiubah, parseTanggal, pilihJenis } from './helpers.js';

describe('sanggah vendor', () => {
    it('bisaDiubah hanya diajukan/diproses', () => {
        assert.equal(bisaDiubah('diajukan'), true);
        assert.equal(bisaDiubah('diproses'), true);
        assert.equal(bisaDiubah('diterima'), false);
        assert.equal(bisaDiubah('ditolak'), false);
    });
    it('parseTanggal opsional dan menolak format salah', () => {
        assert.equal(parseTanggal(''), null);
        assert.ok(parseTanggal('2026-10-01') instanceof Date);
        assert.throws(() => parseTanggal('bukan-tanggal'), new RegExp(SG_MSG.DOKUMEN_TANGGAL));
    });
    it('pilihJenis memakai daftar lazim, selain itu Lainnya', () => {
        assert.equal(pilihJenis('Surat Sanggah'), 'Surat Sanggah');
        assert.equal(pilihJenis('aneh'), 'Lainnya');
    });
});
