import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getUnitPemohonHomeSummaryDummy } from './home-unit-pemohonDummy.js';
import { bebanPersen } from './helpers.js';

describe('dummy home-unit-pemohon', () => {
    it('memuat field wajib', () => {
        const s = getUnitPemohonHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.draft, 'number');
        assert.equal(typeof s.stats.menunggu, 'number');
        assert.equal(typeof s.stats.dikembalikan, 'number');
        assert.equal(typeof s.stats.disetujui_tahun, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});
