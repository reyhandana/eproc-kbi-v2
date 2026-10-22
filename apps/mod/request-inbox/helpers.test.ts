import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    canMarkReady,
    canSelectForConsolidate,
    prioritasLabel,
    resolveInboxStatus,
    resolveInboxSort,
} from './helpers.js';

describe('resolveInboxStatus', () => {
    it('menunggu_review bila belum review dan belum alokasi', () => {
        assert.equal(resolveInboxStatus(null, 'belum'), 'menunggu_review');
        assert.equal(resolveInboxStatus('', 'belum'), 'menunggu_review');
    });

    it('siap_dikonsolidasi bila sudah review dan belum alokasi', () => {
        assert.equal(resolveInboxStatus('2026-10-21T00:00:00Z', 'belum'), 'siap_dikonsolidasi');
    });

    it('diproses mengalahkan review bila ada alokasi', () => {
        assert.equal(resolveInboxStatus('2026-10-21T00:00:00Z', 'sebagian'), 'diproses');
        assert.equal(resolveInboxStatus(null, 'penuh'), 'diproses');
    });
});

describe('canSelect / canMarkReady', () => {
    it('hanya siap yang boleh dipilih', () => {
        assert.equal(canSelectForConsolidate('siap_dikonsolidasi'), true);
        assert.equal(canSelectForConsolidate('menunggu_review'), false);
        assert.equal(canSelectForConsolidate('diproses'), false);
    });

    it('hanya menunggu yang boleh ditandai siap', () => {
        assert.equal(canMarkReady('menunggu_review'), true);
        assert.equal(canMarkReady('siap_dikonsolidasi'), false);
    });
});

describe('resolveInboxSort', () => {
    it('whitelist kolom', () => {
        assert.deepEqual(resolveInboxSort('estimasi', 'asc'), { column: 'r.request_hps', dir: 'asc' });
        assert.equal(resolveInboxSort('hack', 'asc'), null);
    });
});

describe('prioritasLabel', () => {
    it('memetakan nilai umum', () => {
        assert.equal(prioritasLabel('Tinggi'), 'Tinggi');
        assert.equal(prioritasLabel('normal'), 'Normal');
        assert.equal(prioritasLabel(null), '—');
    });
});
