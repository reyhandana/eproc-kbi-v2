import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { formatRequiredFieldsMessage } from './eprocFormValidation.js';

describe('formatRequiredFieldsMessage', () => {
    it('tanpa label → pesan generik', () => {
        assert.equal(formatRequiredFieldsMessage([]), 'Lengkapi isian yang wajib.');
    });
    it('satu / banyak label → daftar setelah titik dua', () => {
        assert.equal(
            formatRequiredFieldsMessage(['Unit Pemohon']),
            'Lengkapi isian yang wajib: Unit Pemohon.',
        );
        assert.equal(
            formatRequiredFieldsMessage(['Kategori Kebutuhan', 'Pagu']),
            'Lengkapi isian yang wajib: Kategori Kebutuhan, Pagu.',
        );
    });
    it('mengabaikan kosong dan menduplikasi', () => {
        assert.equal(
            formatRequiredFieldsMessage(['Pagu', '', 'Pagu', '  ']),
            'Lengkapi isian yang wajib: Pagu.',
        );
    });
});
