import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateForm, validateForSave } from './form-rules.js';

/** Isian lengkap untuk diajukan. */
const lengkap = {
    helpdesk_tiket_judul: 'Tidak bisa unggah penawaran',
    helpdesk_kategori_id: 'kat',
    helpdesk_tiket_prioritas: 'tinggi',
    isi_ada: true,
};

describe('form tiket helpdesk', () => {
    it('mengizinkan draf hanya dengan judul', () => {
        assert.equal(validateForSave({ helpdesk_tiket_judul: 'Kendala akun' }, 'draft'), null);
        assert.match(validateForSave({ helpdesk_tiket_judul: '  ' }, 'draft') ?? '', /Judul/);
    });

    it('menolak pengajuan yang belum lengkap dan membatasi persen di 90', () => {
        assert.match(validateForSave({ helpdesk_tiket_judul: 'Kendala' }, 'lanjut') ?? '', /kategori/);
        assert.equal(validateForSave(lengkap, 'lanjut'), null);
        assert.equal(evaluateForm(lengkap).percent, 90);
        assert.equal(evaluateForm({ helpdesk_tiket_judul: 'Kendala' }).percent, 23);
    });
});
