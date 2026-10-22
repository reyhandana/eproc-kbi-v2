import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    canSetupAanwijzing,
    normalizeAanwijzingAkses,
    parseStatusFilter,
    resolveAanwijzingSort,
} from './eprocAanwijzingHelpers.js';

describe('resolveAanwijzingSort', () => {
    it('hanya kunci whitelist; arah default asc', () => {
        assert.deepEqual(resolveAanwijzingSort('jadwal', 'desc'), { column: 'a.aanwijzing_mulai', dir: 'desc' });
        assert.deepEqual(resolveAanwijzingSort('paket', ''), { column: 'p.paket_judul', dir: 'asc' });
        assert.equal(resolveAanwijzingSort('p.paket_judul; drop table x', 'asc'), null);
        assert.equal(resolveAanwijzingSort(undefined, undefined), null);
    });
});

describe('parseStatusFilter', () => {
    it('kosong → semua; nilai dikenal lolos; asing ditolak', () => {
        assert.equal(parseStatusFilter(''), '');
        assert.equal(parseStatusFilter('BELUM'), 'belum');
        assert.equal(parseStatusFilter('selesai'), 'selesai');
        assert.throws(() => parseStatusFilter('apa-saja'));
    });
});

describe('canSetupAanwijzing', () => {
    it('butuh paket diumumkan; selesai tidak boleh diubah; dibatalkan boleh buat baru', () => {
        assert.equal(canSetupAanwijzing('published', undefined), true);
        assert.equal(canSetupAanwijzing('berjalan', 'berlangsung'), true);
        assert.equal(canSetupAanwijzing('berjalan', 'dibatalkan'), true);
        assert.equal(canSetupAanwijzing('draft', undefined), false);
        assert.equal(canSetupAanwijzing('berjalan', 'selesai'), false);
    });
});

describe('normalizeAanwijzingAkses', () => {
    it('online wajib link http(s); map dikosongkan', () => {
        assert.throws(() => normalizeAanwijzingAkses('online', { link: '' }));
        assert.throws(() => normalizeAanwijzingAkses('online', { link: 'meet.google.com/x' }));
        const ok = normalizeAanwijzingAkses('online', { link: 'https://meet.google.com/abc', lokasi: 'catatan' });
        assert.equal(ok.link, 'https://meet.google.com/abc');
        assert.equal(ok.lokasi, 'catatan');
        assert.equal(ok.map_url, null);
    });

    it('offline wajib lokasi; map URL opsional http(s)', () => {
        assert.throws(() => normalizeAanwijzingAkses('offline', { lokasi: '' }));
        assert.throws(() => normalizeAanwijzingAkses('offline', { lokasi: 'Jl. A', map_url: 'maps.google.com' }));
        const ok = normalizeAanwijzingAkses('offline', {
            lokasi: 'Jl. Merdeka 1',
            map_url: 'https://maps.google.com/?q=-6.2,106.8',
        });
        assert.equal(ok.lokasi, 'Jl. Merdeka 1');
        assert.equal(ok.link, null);
        assert.match(String(ok.map_url), /^https:\/\//);
    });

    it('hybrid tidak wajib link/map', () => {
        const ok = normalizeAanwijzingAkses('hybrid', {});
        assert.equal(ok.link, null);
        assert.equal(ok.map_url, null);
        assert.equal(ok.lokasi, null);
    });
});
