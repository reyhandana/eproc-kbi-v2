import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getAdminHomeSummaryDummy } from './home-adminDummy.js';
import { bebanPersen } from './helpers.js';

describe('dummy home-admin', () => {
    it('memuat field wajib', () => {
        const s = getAdminHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.pengguna_aktif, 'number');
        assert.equal(typeof s.stats.modul_aktif, 'number');
        assert.equal(typeof s.stats.sesi, 'number');
        assert.equal(typeof s.stats.jejak_hari_ini, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });

    it('KPI dummy sesuai kontrak', () => {
        const s = getAdminHomeSummaryDummy({});
        assert.equal(s.data_source, 'dummy');
        assert.equal(s.stats.pengguna_aktif, 11);
        assert.equal(s.stats.modul_aktif, 24);
        assert.equal(s.stats.sesi, 4);
        assert.equal(s.stats.jejak_hari_ini, 9);
        assert.ok(s.antrian.length <= 8);
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
        assert.ok(s.antrian.length === s.stats.sesi);
        const linked = [
            ...s.perlu_tindakan.map((item) => item.module_id ?? ''),
            ...s.antrian.map((row) => row.deep_link),
        ].join(' ');
        assert.equal(linked.includes('dev-db-explorer'), false);
        assert.equal(linked.includes('code-module'), false);
        assert.equal(linked.includes('dev-modules'), false);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});
