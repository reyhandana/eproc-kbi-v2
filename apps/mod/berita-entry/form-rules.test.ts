import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

/** Isian yang cukup untuk diterbitkan. */
const SIAP = {
    berita_judul: 'Jadwal aanwijzing',
    berita_jenis: 'pengumuman',
    berita_kategori_id: 'kat-1',
    berita_ringkasan: 'Ringkas',
    isi_ada: true,
    sampul_ada: true,
    audiens_ada: true,
};

describe('form berita', () => {
    it('draf hanya mewajibkan judul', () => {
        assert.equal(validateForSave({ berita_judul: '  ' }, 'draft'), 'Judul wajib diisi.');
        assert.equal(validateForSave({ berita_judul: 'Info' }, 'draft'), null);
    });

    it('terbit menolak isi atau sasaran yang kosong', () => {
        assert.equal(validateForSave({ ...SIAP, isi_ada: false }, 'lanjut'), 'Isi tulisan wajib diisi sebelum diterbitkan.');
        assert.equal(validateForSave({ ...SIAP, audiens_ada: false }, 'lanjut'), 'Pilih minimal satu tujuan pembaca sebelum diterbitkan.');
        assert.equal(validateForSave(SIAP, 'lanjut'), null);
    });

    it('menghitung persen dari bagian yang terisi', () => {
        const hasil = evaluateForm({ berita_judul: 'Info', berita_jenis: 'berita' });
        assert.equal(hasil.filled, 2);
        assert.equal(hasil.total, 7);
        assert.equal(hasil.sections[0]?.missing.includes('Kategori'), true);
        assert.equal(evaluateForm(SIAP).percent, 100);
    });
});
