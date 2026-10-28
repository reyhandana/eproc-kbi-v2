import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getExecutiveHomeSummaryDummy } from './home-executiveDummy.js';
import { bebanPersen, isKontrakAktifStatus, isPaketBerjalanStatus, isRupDisetujuiStatus } from './helpers.js';

describe('dummy home-executive', () => {
    it('memuat field wajib', () => {
        const s = getExecutiveHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.rup_disetujui, 'number');
        assert.equal(typeof s.stats.pr_disetujui, 'number');
        assert.equal(typeof s.stats.paket_berjalan, 'number');
        assert.equal(typeof s.stats.kontrak_aktif, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });

    it('KPI dummy sesuai kontrak', () => {
        const s = getExecutiveHomeSummaryDummy({});
        assert.equal(s.data_source, 'dummy');
        assert.equal(s.stats.rup_disetujui, 18);
        assert.equal(s.stats.pr_disetujui, 11);
        assert.equal(s.stats.paket_berjalan, 6);
        assert.equal(s.stats.kontrak_aktif, 4);
        assert.ok(s.antrian.length <= 8);
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
        assert.ok(s.daftar_kerja.length === s.stats.paket_berjalan);
        assert.ok(s.antrian.length === s.stats.kontrak_aktif);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});

describe('whitelist status eksekutif', () => {
    it('RUP disetujui: disetujui final', () => {
        assert.equal(isRupDisetujuiStatus('disetujui'), true);
        assert.equal(isRupDisetujuiStatus('final'), true);
        assert.equal(isRupDisetujuiStatus('draft'), false);
    });

    it('paket berjalan: published berjalan evaluasi', () => {
        assert.equal(isPaketBerjalanStatus('published'), true);
        assert.equal(isPaketBerjalanStatus('berjalan'), true);
        assert.equal(isPaketBerjalanStatus('evaluasi'), true);
        assert.equal(isPaketBerjalanStatus('draft'), false);
    });

    it('kontrak aktif: active saja', () => {
        assert.equal(isKontrakAktifStatus('active'), true);
        assert.equal(isKontrakAktifStatus('suspended'), false);
        assert.equal(isKontrakAktifStatus('draft'), false);
    });
});
