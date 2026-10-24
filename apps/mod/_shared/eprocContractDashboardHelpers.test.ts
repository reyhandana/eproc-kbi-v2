import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    average,
    outstandingAmount,
    planPercent,
    progressGap,
} from './eprocContractDashboardHelpers.js';

describe('planPercent', () => {
    it('menghitung titik tengah periode', () => {
        assert.equal(planPercent('2026-01-01', '2026-01-11', '2026-01-06'), 50);
    });

    it('menjepit sebelum mulai dan sesudah selesai', () => {
        assert.equal(planPercent('2026-02-01', '2026-03-01', '2026-01-01'), 0);
        assert.equal(planPercent('2026-02-01', '2026-03-01', '2026-04-01'), 100);
    });

    it('menolak tanggal yang tidak urut', () => {
        assert.equal(planPercent('2026-03-01', '2026-02-01', '2026-02-15'), null);
        assert.equal(planPercent(null, '2026-02-01', '2026-02-15'), null);
    });
});

describe('progressGap', () => {
    it('mengurangi rencana dari realisasi', () => {
        assert.equal(progressGap(80, 75), -5);
        assert.equal(progressGap(null, 75), null);
    });
});

describe('outstandingAmount', () => {
    it('tidak menghasilkan angka negatif', () => {
        assert.equal(outstandingAmount(300, 100), 200);
        assert.equal(outstandingAmount(100, 180), 0);
    });
});

describe('average', () => {
    it('mengosongkan daftar tanpa nilai', () => {
        assert.equal(average([]), null);
        assert.equal(average([70, 80]), 75);
    });
});
