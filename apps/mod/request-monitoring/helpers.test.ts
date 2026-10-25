import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    isRunningStatus,
    parseOrganisasiFilter,
    parseStatusFilter,
    parseTahunFilter,
    resolveMonitorSort,
} from './helpers.js';

describe('isRunningStatus', () => {
    it('hanya dikirim, pending, dan disetujui', () => {
        assert.equal(isRunningStatus('pending'), true);
        assert.equal(isRunningStatus('Disetujui'), true);
        assert.equal(isRunningStatus('draft'), false);
        assert.equal(isRunningStatus('ditolak'), false);
        assert.equal(isRunningStatus('dikembalikan'), false);
    });
});

describe('parseStatusFilter', () => {
    it('kosong berarti semua status berjalan', () => {
        assert.deepEqual(parseStatusFilter(''), { ok: true, status: null });
        assert.deepEqual(parseStatusFilter(' pending '), { ok: true, status: 'pending' });
    });

    it('menolak status di luar pantauan', () => {
        assert.deepEqual(parseStatusFilter('draft'), { ok: false });
        assert.deepEqual(parseStatusFilter('ditolak'), { ok: false });
    });
});

describe('parseTahunFilter', () => {
    it('menerima tahun dan menolak teks', () => {
        assert.deepEqual(parseTahunFilter('2026'), { ok: true, tahun: 2026 });
        assert.deepEqual(parseTahunFilter(''), { ok: true, tahun: null });
        assert.deepEqual(parseTahunFilter('tahun-ini'), { ok: false });
    });
});

describe('parseOrganisasiFilter', () => {
    it('menerima UUID dan menolak kode bebas', () => {
        const id = '11111111-1111-1111-1111-111111111111';
        assert.deepEqual(parseOrganisasiFilter(id), { ok: true, id });
        assert.deepEqual(parseOrganisasiFilter(''), { ok: true, id: null });
        assert.deepEqual(parseOrganisasiFilter('UNIT-01'), { ok: false });
    });
});

describe('resolveMonitorSort', () => {
    it('whitelist kolom dan menolak kunci asing', () => {
        assert.deepEqual(resolveMonitorSort('hps', 'desc', {}), { column: 'r.request_hps', dir: 'desc' });
        assert.equal(resolveMonitorSort('hack', 'asc', {}), null);
        assert.equal(resolveMonitorSort('unit', 'asc', { hasUnit: false }), null);
        assert.deepEqual(resolveMonitorSort('unit', 'asc', { hasUnit: true }), {
            column: 'org.organisasi_nama',
            dir: 'asc',
        });
    });
});
