import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getLegalHomeSummaryDummy } from './home-legalDummy.js';
import { bebanPersen, isAktifStatus, isSelesaiStatus } from './helpers.js';

describe('dummy home-legal', () => {
    it('memuat field wajib', () => {
        const s = getLegalHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.draf, 'number');
        assert.equal(typeof s.stats.menunggu, 'number');
        assert.equal(typeof s.stats.aktif, 'number');
        assert.equal(typeof s.stats.selesai_tahun, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });

    it('KPI dummy sesuai kontrak', () => {
        const s = getLegalHomeSummaryDummy({});
        assert.equal(s.data_source, 'dummy');
        assert.equal(s.stats.draf, 2);
        assert.equal(s.stats.menunggu, 3);
        assert.equal(s.stats.aktif, 4);
        assert.equal(s.stats.selesai_tahun, 1);
        assert.ok(s.antrian.length <= 8);
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});

describe('whitelist status kontrak', () => {
    it('aktif: active suspended', () => {
        assert.equal(isAktifStatus('active'), true);
        assert.equal(isAktifStatus('suspended'), true);
        assert.equal(isAktifStatus('draft'), false);
    });

    it('selesai: completed closed', () => {
        assert.equal(isSelesaiStatus('completed'), true);
        assert.equal(isSelesaiStatus('closed'), true);
        assert.equal(isSelesaiStatus('expired'), false);
        assert.equal(isSelesaiStatus('active'), false);
    });
});
