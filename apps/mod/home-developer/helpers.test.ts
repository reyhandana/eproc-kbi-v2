import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getDeveloperHomeSummaryDummy } from './home-developerDummy.js';
import { bebanPersen } from './helpers.js';

describe('dummy home-developer', () => {
    it('memuat field wajib', () => {
        const s = getDeveloperHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.pengguna_aktif, 'number');
        assert.equal(typeof s.stats.modul_aktif, 'number');
        assert.equal(typeof s.stats.sesi, 'number');
        assert.equal(typeof s.stats.jejak_hari_ini, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });

    it('KPI dummy sesuai kontrak', () => {
        const s = getDeveloperHomeSummaryDummy({});
        assert.equal(s.data_source, 'dummy');
        assert.equal(s.stats.pengguna_aktif, 14);
        assert.equal(s.stats.modul_aktif, 28);
        assert.equal(s.stats.sesi, 5);
        assert.equal(s.stats.jejak_hari_ini, 17);
        assert.ok(s.antrian.length <= 8);
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
        assert.ok(s.antrian.length === s.stats.sesi);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});
