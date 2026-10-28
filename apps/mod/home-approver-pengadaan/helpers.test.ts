import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { getApproverPengadaanHomeSummaryDummy } from './home-approver-pengadaanDummy.js';
import { bebanPersen, isPaketBerjalanStatus, isReviewPaketStatus } from './helpers.js';

describe('dummy home-approver-pengadaan', () => {
    it('memuat field wajib', () => {
        const s = getApproverPengadaanHomeSummaryDummy({});
        assert.equal(s.is_dummy, true);
        assert.equal(typeof s.stats.review_paket, 'number');
        assert.equal(typeof s.stats.pr_masuk, 'number');
        assert.equal(typeof s.stats.paket_berjalan, 'number');
        assert.equal(typeof s.stats.monitoring, 'number');
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });

    it('KPI dummy sesuai kontrak', () => {
        const s = getApproverPengadaanHomeSummaryDummy({});
        assert.equal(s.data_source, 'dummy');
        assert.equal(s.stats.review_paket, 3);
        assert.equal(s.stats.pr_masuk, 2);
        assert.equal(s.stats.paket_berjalan, 4);
        assert.equal(s.stats.monitoring, 1);
        assert.ok(s.antrian.length <= 8);
        assert.ok(s.daftar_kerja.length <= 8);
        assert.ok(s.aktivitas.length <= 8);
    });
});

describe('bebanPersen', () => {
    it('0 bila total 0', () => assert.equal(bebanPersen(0, 0), 0));
    it('pembulatan', () => assert.equal(bebanPersen(1, 4), 25));
});

describe('whitelist status paket', () => {
    it('review: draft pending disetujui', () => {
        assert.equal(isReviewPaketStatus('draft'), true);
        assert.equal(isReviewPaketStatus('pending'), true);
        assert.equal(isReviewPaketStatus('disetujui'), true);
        assert.equal(isReviewPaketStatus('published'), false);
    });

    it('berjalan: published berjalan evaluasi', () => {
        assert.equal(isPaketBerjalanStatus('published'), true);
        assert.equal(isPaketBerjalanStatus('berjalan'), true);
        assert.equal(isPaketBerjalanStatus('evaluasi'), true);
        assert.equal(isPaketBerjalanStatus('draft'), false);
    });
});
