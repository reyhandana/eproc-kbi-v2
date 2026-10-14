import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { canSetupAanwijzing, parseStatusFilter, resolveAanwijzingSort } from './eprocAanwijzingHelpers.js';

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
    it('butuh paket diumumkan dan aanwijzing belum selesai', () => {
        assert.equal(canSetupAanwijzing('published', undefined), true);
        assert.equal(canSetupAanwijzing('berjalan', 'berlangsung'), true);
        assert.equal(canSetupAanwijzing('draft', undefined), false);
        assert.equal(canSetupAanwijzing('berjalan', 'selesai'), false);
    });
});
