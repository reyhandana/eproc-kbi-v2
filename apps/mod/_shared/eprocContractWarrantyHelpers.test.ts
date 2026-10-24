import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertClaimInsidePeriod,
    assertRetentionReleasable,
    claimSlaDue,
    displayWarrantyStatus,
    isNearWarrantyEnd,
    keepNearEndNotice,
    nextClaimStatus,
    nextRetentionOnUpsert,
    parseWarrantyUpsert,
    resolveWarrantyWindow,
} from './eprocContractWarrantyHelpers.js';

describe('resolveWarrantyWindow', () => {
    it('memakai starts_at eksplisit walaupun tanggal BAST final ikut terkirim', () => {
        const period = resolveWarrantyWindow({
            startsAt: '2026-06-01',
            endsAt: '2027-06-01',
            bastFinalAt: '2026-01-15',
        });
        assert.equal(period.startsAt, '2026-06-01');
        assert.equal(period.endsAt, '2027-06-01');
        assert.notEqual(period.startsAt, '2026-01-15');
    });

    it('menolak tanggal mulai kosong meskipun tanggal BAST final ada', () => {
        assert.throws(
            () => resolveWarrantyWindow({ startsAt: '', endsAt: '2027-06-01', bastFinalAt: '2026-01-15' }),
            /ERR_VALIDATE_422:.*bukan dari berita acara/,
        );
    });

    it('menolak selesai sebelum mulai', () => {
        assert.throws(
            () => resolveWarrantyWindow({ startsAt: '2026-08-01', endsAt: '2026-07-01' }),
            /ERR_VALIDATE_422:.*lebih awal/,
        );
    });
});

describe('parseWarrantyUpsert', () => {
    it('mengabaikan bast_final_at pada payload simpan', () => {
        const draft = parseWarrantyUpsert({
            contract_id: '11111111-1111-4111-8111-111111111111',
            judul: 'Pemeliharaan genset',
            starts_at: '2026-09-01',
            ends_at: '2027-09-01',
            bast_final_at: '2026-03-01',
            retention_status: 'held',
            retention_amount: 1500000,
        });
        assert.equal(draft.startsAt, '2026-09-01');
        assert.equal(draft.retentionStatus, 'held');
        assert.equal(draft.retentionAmount, 1500000);
        assert.equal(draft.slaResponseDays, 3);
        assert.equal(draft.slaResolveDays, 14);
    });
});

describe('claimSlaDue', () => {
    it('menghitung tenggat dari tanggal ajuan', () => {
        const due = claimSlaDue('2026-10-01', 3, 14);
        assert.equal(due.responseDue, '2026-10-04');
        assert.equal(due.resolveDue, '2026-10-15');
    });
});

describe('isNearWarrantyEnd', () => {
    it('masuk jendela 0 sampai 14 hari dan di luar itu tidak', () => {
        assert.equal(isNearWarrantyEnd('2026-10-24', '2026-10-24'), true);
        assert.equal(isNearWarrantyEnd('2026-11-07', '2026-10-24'), true);
        assert.equal(isNearWarrantyEnd('2026-11-08', '2026-10-24'), false);
        assert.equal(isNearWarrantyEnd('2026-10-23', '2026-10-24'), false);
    });
});

describe('keepNearEndNotice', () => {
    it('menghapus stempel bila tanggal selesai berubah', () => {
        assert.equal(keepNearEndNotice('2026-11-01', '2026-12-01', true), false);
        assert.equal(keepNearEndNotice('2026-11-01', '2026-11-01', true), true);
    });
});

describe('displayWarrantyStatus', () => {
    it('menandai berakhir dari tanggal selesai tanpa menutup baris', () => {
        assert.equal(displayWarrantyStatus('active', '2026-10-01', '2026-10-24'), 'expired');
        assert.equal(displayWarrantyStatus('active', '2026-12-01', '2026-10-24'), 'active');
        assert.equal(displayWarrantyStatus('closed', '2026-12-01', '2026-10-24'), 'closed');
    });
});

describe('assertClaimInsidePeriod', () => {
    it('menolak klaim di luar jendela mulai–selesai', () => {
        assert.throws(
            () => assertClaimInsidePeriod('2026-05-01', '2026-06-01', '2027-06-01', 'active'),
            /belum dimulai/,
        );
        assert.throws(
            () => assertClaimInsidePeriod('2027-07-01', '2026-06-01', '2027-06-01', 'active'),
            /sudah berakhir/,
        );
        assert.doesNotThrow(() => assertClaimInsidePeriod('2026-06-01', '2026-06-01', '2027-06-01', 'active'));
    });
});

describe('nextClaimStatus', () => {
    it('mengizinkan diajukan menjadi ditangani lalu selesai, dan menolak ulang', () => {
        assert.equal(nextClaimStatus('submitted', 'in_progress'), 'in_progress');
        assert.equal(nextClaimStatus('in_progress', 'resolved'), 'resolved');
        assert.throws(() => nextClaimStatus('resolved', 'rejected'), /Status klaim/);
    });
});

describe('assertRetentionReleasable', () => {
    it('menolak pelepasan bila masih ada klaim terbuka', () => {
        assert.throws(() => assertRetentionReleasable('held', 1), /belum selesai/);
        assert.doesNotThrow(() => assertRetentionReleasable('held', 0));
        assert.throws(() => assertRetentionReleasable('none', 0), /tidak menahan/);
    });
});

describe('nextRetentionOnUpsert', () => {
    it('tidak mengembalikan retensi yang sudah dilepas menjadi tidak ada', () => {
        assert.equal(nextRetentionOnUpsert('released', 'none'), 'released');
        assert.throws(() => nextRetentionOnUpsert('held', 'none'), /pelepasan/);
        assert.equal(nextRetentionOnUpsert('none', 'held'), 'held');
    });
});
