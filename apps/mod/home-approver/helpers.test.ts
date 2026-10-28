import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getApproverHomeSummaryDummy } from './home-approverDummy.js';
import { deepLinkForTipeDokumen, hariTertunda } from './helpers.js';

describe('dummy home-approver', () => {
    it('memuat field wajib', () => {
        const s = getApproverHomeSummaryDummy({});
        assert.equal(typeof s.stats.menunggu, 'number');
        assert.ok(Array.isArray(s.antrian));
        assert.ok(s.antrian.length <= 8);
    });

    it('KPI dummy sesuai kontrak', () => {
        const s = getApproverHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(s.data_source, 'dummy');
        assert.equal(s.stats.menunggu, 4);
        assert.equal(s.stats.tertunda, 1);
        assert.equal(s.stats.diputus_minggu, 2);
        assert.equal(s.stats.antrian, 4);
        assert.equal(s.antrian.length, 4);
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});

describe('hariTertunda', () => {
    it('0 bila created_at kosong', () => {
        assert.equal(hariTertunda(null, '2026-10-28'), 0);
    });

    it('selisih hari UTC dari created_at vs today', () => {
        assert.equal(hariTertunda('2026-10-25T08:00:00.000Z', '2026-10-28'), 3);
        assert.equal(hariTertunda('2026-10-28', '2026-10-28'), 0);
        assert.equal(hariTertunda('2026-10-29', '2026-10-28'), 0);
    });
});

describe('deepLinkForTipeDokumen', () => {
    it('memetakan tipe dokumen ke path modul', () => {
        assert.equal(deepLinkForTipeDokumen('request'), '/m/request');
        assert.equal(deepLinkForTipeDokumen('plan'), '/m/plan');
        assert.equal(deepLinkForTipeDokumen('unknown-x'), '/m/inbox');
    });
});
