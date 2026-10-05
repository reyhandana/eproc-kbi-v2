import assert from 'node:assert/strict';
import test from 'node:test';
import {
    AANWIJZING_METODE,
    formatAanwijzingNomor,
    isHadirStatus,
    parseWaktu,
    pickEnum,
    requireAlasanFor,
    validateJadwal,
} from './eprocAanwijzingHelpers.js';

test('parseWaktu: kosong → null, tidak valid → galat', () => {
    assert.equal(parseWaktu(''), null);
    assert.equal(parseWaktu(undefined), null);
    assert.ok(parseWaktu('2026-10-05T09:00:00Z') instanceof Date);
    assert.throws(() => parseWaktu('bukan tanggal'));
});

test('validateJadwal: mulai wajib dan selesai tidak lebih awal', () => {
    const a = new Date('2026-10-05T09:00:00Z');
    const b = new Date('2026-10-05T11:00:00Z');
    assert.throws(() => validateJadwal(null, null));
    assert.throws(() => validateJadwal(b, a));
    assert.doesNotThrow(() => validateJadwal(a, b));
    assert.doesNotThrow(() => validateJadwal(a, null));
});

test('pickEnum: default, valid, dan tidak dikenal', () => {
    assert.equal(pickEnum('', AANWIJZING_METODE, 'offline', 'x'), 'offline');
    assert.equal(pickEnum('Online', AANWIJZING_METODE, 'offline', 'x'), 'online');
    assert.throws(() => pickEnum('teleport', AANWIJZING_METODE, 'offline', 'x'));
});

test('verifikasi: hanya status hadir dihitung hadir; tolak wajib alasan', () => {
    assert.equal(isHadirStatus('hadir'), true);
    assert.equal(isHadirStatus('ditolak'), false);
    assert.throws(() => requireAlasanFor('ditolak', ' '));
    assert.throws(() => requireAlasanFor('tidak_hadir', ''));
    assert.doesNotThrow(() => requireAlasanFor('hadir', ''));
    assert.doesNotThrow(() => requireAlasanFor('ditolak', 'Dokumen tidak sesuai'));
});

test('formatAanwijzingNomor: AANW-tahun-urut 4 digit', () => {
    assert.equal(formatAanwijzingNomor(2026, 7), 'AANW-2026-0007');
});
