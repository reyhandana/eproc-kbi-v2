import assert from 'node:assert/strict';
import test from 'node:test';
import { foldStatusCounts, formatBcNomor, parseSkor, resolveSesiSort } from './helpers.js';

test('formatBcNomor: BC-tahun-urut 4 digit', () => {
    assert.equal(formatBcNomor(2026, 3), 'BC-2026-0003');
});

test('parseSkor: kosong → null, negatif/non-angka → galat, dibulatkan 2 desimal', () => {
    assert.equal(parseSkor(''), null);
    assert.equal(parseSkor('85.456'), 85.46);
    assert.equal(parseSkor(0), 0);
    assert.throws(() => parseSkor(-1));
    assert.throws(() => parseSkor('abc'));
});

test('resolveSesiSort: whitelist saja', () => {
    assert.deepEqual(resolveSesiSort('mulai', 'desc'), { column: 's.sesi_mulai', dir: 'desc' });
    assert.deepEqual(resolveSesiSort('PAKET', 'x'), { column: 'p.paket_judul', dir: 'asc' });
    assert.equal(resolveSesiSort('p.paket_judul; drop table paket', 'asc'), null);
});

test('foldStatusCounts: status null/tak dikenal dihitung belum', () => {
    assert.deepEqual(foldStatusCounts([{ status: null, c: 2 }, { status: 'selesai', c: '1' }, { status: 'aneh', c: 1 }]), {
        belum: 3,
        dijadwalkan: 0,
        berlangsung: 0,
        selesai: 1,
        dibatalkan: 0,
    });
});
