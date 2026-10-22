import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { jenisBarisLabel, parseJenisKontrakFilter, resolveSummarySort } from './helpers.js';

describe('jenisBarisLabel', () => {
    it('membedakan lumpsum vs rincian', () => {
        assert.equal(jenisBarisLabel('lumpsum'), 'Lumpsum');
        assert.equal(jenisBarisLabel('Lumpsum'), 'Lumpsum');
        assert.equal(jenisBarisLabel('harga satuan'), 'Rincian');
        assert.equal(jenisBarisLabel(null), 'Rincian');
    });
});

describe('parseJenisKontrakFilter', () => {
    it('normalisasi nilai filter', () => {
        assert.equal(parseJenisKontrakFilter('lumpsum'), 'lumpsum');
        assert.equal(parseJenisKontrakFilter('rincian'), 'rincian');
        assert.equal(parseJenisKontrakFilter(''), 'semua');
    });
});

describe('resolveSummarySort', () => {
    it('whitelist kolom', () => {
        assert.deepEqual(resolveSummarySort('subtotal', 'asc'), {
            column: 'li.request_lingkup_item_subtotal',
            dir: 'asc',
        });
        assert.equal(resolveSummarySort('hack', 'desc'), null);
    });
});
