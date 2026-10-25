import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    average,
    bucketJatuhTempo,
    contractDashboardPatternLabel,
    isCompletedContractStatus,
    isContractNeedsAttention,
    outstandingAmount,
    parseContractDashboardFilter,
    planPercent,
    progressGap,
    resolveContractDashboardSort,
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

describe('parseContractDashboardFilter', () => {
    it('memakai tahun berjalan untuk tahun kosong atau di luar batas', () => {
        assert.equal(parseContractDashboardFilter({}, 2026).tahun, 2026);
        assert.equal(parseContractDashboardFilter({ tahun: 1999 }, 2026).tahun, 2026);
        assert.equal(parseContractDashboardFilter({ tahun: 2101 }, 2026).tahun, 2026);
    });

    it('mempertahankan tahun valid 2000 sampai 2100', () => {
        assert.equal(parseContractDashboardFilter({ tahun: 2000 }, 2026).tahun, 2000);
        assert.equal(parseContractDashboardFilter({ tahun: 2100 }, 2026).tahun, 2100);
    });
});

describe('bucketJatuhTempo', () => {
    it('memetakan batas setiap bucket dan menolak nilai di luar rentang', () => {
        assert.equal(bucketJatuhTempo(0), '0_30');
        assert.equal(bucketJatuhTempo(30), '0_30');
        assert.equal(bucketJatuhTempo(31), '31_60');
        assert.equal(bucketJatuhTempo(60), '31_60');
        assert.equal(bucketJatuhTempo(61), '61_90');
        assert.equal(bucketJatuhTempo(90), '61_90');
        assert.equal(bucketJatuhTempo(-1), null);
        assert.equal(bucketJatuhTempo(91), null);
    });
});

describe('predikat perhatian dan selesai', () => {
    it('selalu memasukkan draf dan membatasi kontrak aktif pada 30 hari', () => {
        assert.equal(isContractNeedsAttention('draft', null), true);
        assert.equal(isContractNeedsAttention('active', -3), true);
        assert.equal(isContractNeedsAttention('active', 30), true);
        assert.equal(isContractNeedsAttention('active', 31), false);
        assert.equal(isContractNeedsAttention('completed', 1), false);
    });

    it('menganggap completed, closed, dan expired sebagai selesai', () => {
        assert.equal(isCompletedContractStatus('completed'), true);
        assert.equal(isCompletedContractStatus('closed'), true);
        assert.equal(isCompletedContractStatus('expired'), true);
        assert.equal(isCompletedContractStatus('active'), false);
    });
});

describe('label pola dan urutan daftar', () => {
    it('memakai label SSOT untuk tiga pola baku dan fallback ramah', () => {
        assert.equal(contractDashboardPatternLabel('legal_handoff'), 'Pola A — Handoff Legal');
        assert.equal(contractDashboardPatternLabel('po_spk_agreement_bast'), 'Pola B — PO/Agreement/BAST');
        assert.equal(contractDashboardPatternLabel('simple_spk'), 'Pola C — SPK sederhana');
        assert.equal(contractDashboardPatternLabel(null), 'Belum ditentukan');
        assert.equal(contractDashboardPatternLabel('custom'), 'Pola lainnya');
    });

    it('menolak kunci urutan asing dengan fallback terbaru', () => {
        assert.deepEqual(resolveContractDashboardSort('vendor', 'asc'), { column: 'v.vendor_nama', dir: 'asc' });
        assert.deepEqual(resolveContractDashboardSort('drop table', 'asc'), { column: 'c.created_at', dir: 'asc' });
    });
});
