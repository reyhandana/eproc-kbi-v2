import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveKatalogDokumenJenis } from './katalogFileStorage.js';

describe('katalogFileStorage', () => {
    it('resolveKatalogDokumenJenis dari hint atau MIME', () => {
        assert.equal(resolveKatalogDokumenJenis('image/png', 'brosur'), 'brosur');
        assert.equal(resolveKatalogDokumenJenis('image/jpeg'), 'gambar');
        assert.equal(resolveKatalogDokumenJenis('application/pdf'), 'brosur');
        assert.equal(resolveKatalogDokumenJenis('application/vnd.ms-excel'), 'lain');
    });
});
