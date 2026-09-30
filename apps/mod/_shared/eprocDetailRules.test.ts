import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { durationDays, initialsOf, relativeDays, utilisasiPersen } from './eprocDetailRules.js';

/** Hari ini tetap untuk tes: 1 Okt 2026. */
const TODAY = new Date(2026, 9, 1);

describe('relativeDays', () => {
    it('masa depan, hari ini, masa lalu', () => {
        assert.equal(relativeDays('2026-10-15', TODAY), 'Dalam 14 hari');
        assert.equal(relativeDays('2026-10-01', TODAY), 'Hari ini');
        assert.equal(relativeDays('2026-09-28', TODAY), '3 hari lalu');
    });
    it('kosong / tidak valid → teks kosong', () => {
        assert.equal(relativeDays(null, TODAY), '');
        assert.equal(relativeDays('bukan tanggal', TODAY), '');
    });
});

describe('durationDays', () => {
    it('hitung hari mulai → kontrak', () => {
        assert.equal(durationDays('2026-10-15', '2026-11-20'), 36);
        assert.equal(durationDays('2026-09-28', '2026-09-28'), 0);
    });
    it('kosong atau terbalik → null', () => {
        assert.equal(durationDays(null, '2026-11-20'), null);
        assert.equal(durationDays('2026-11-20', '2026-10-15'), null);
    });
});

describe('utilisasiPersen', () => {
    it('0%, parsial, penuh, pagu 0', () => {
        assert.equal(utilisasiPersen(850000000, 850000000), 0);
        assert.equal(utilisasiPersen(1000, 250), 75);
        assert.equal(utilisasiPersen(1000, 0), 100);
        assert.equal(utilisasiPersen(0, 0), 0);
    });
    it('dibatasi 0–100', () => {
        assert.equal(utilisasiPersen(1000, -500), 100);
        assert.equal(utilisasiPersen(1000, 2000), 0);
    });
});

describe('initialsOf', () => {
    it('dua kata → dua huruf; satu kata → dua huruf pertama; gelar/tanda baca diabaikan', () => {
        assert.equal(initialsOf('Agung Dwiyantoro, S.Pd'), 'AD');
        assert.equal(initialsOf('Administrator'), 'AD');
        assert.equal(initialsOf('rina maharani'), 'RM');
        assert.equal(initialsOf(''), '?');
        assert.equal(initialsOf(null), '?');
    });
});
