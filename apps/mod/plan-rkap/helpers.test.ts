import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseRkapKategori, parseRkapStatus, parseRkapTahun, resolveRkapSort, rkapSyncMessage, RKAP_MSG } from './helpers.js';

describe('resolveRkapSort', () => {
    it('memetakan kunci daftar ke kolom dan arah', () => {
        assert.deepEqual(resolveRkapSort('pagu', 'desc'), { column: 'r.plan_rkap_pagu', dir: 'desc' });
        assert.deepEqual(resolveRkapSort('nama', 'asc'), { column: 'r.plan_rkap_nama', dir: 'asc' });
    });

    it('mengabaikan kunci yang tidak diizinkan', () => {
        assert.equal(resolveRkapSort('tenant_id', 'asc'), null);
        assert.equal(resolveRkapSort('', 'desc'), null);
    });
});

describe('parseRkapStatus', () => {
    it('menerima status sumber', () => {
        assert.equal(parseRkapStatus('Aktif'), 'aktif');
        assert.equal(parseRkapStatus('ditutup'), 'ditutup');
    });

    it('menolak status lain', () => {
        assert.throws(
            () => parseRkapStatus('draft'),
            (err: Error) => String(err.message).includes(RKAP_MSG.STATUS),
        );
    });
});

describe('parseRkapKategori', () => {
    it('menerima capex dan opex', () => {
        assert.equal(parseRkapKategori('CAPEX'), 'capex');
        assert.equal(parseRkapKategori('opex'), 'opex');
    });

    it('menolak kategori lain', () => {
        assert.throws(
            () => parseRkapKategori('rup'),
            (err: Error) => String(err.message).includes(RKAP_MSG.KATEGORI),
        );
    });
});

describe('rkapSyncMessage', () => {
    it('menyebut jumlah pos yang disinkronkan', () => {
        assert.equal(rkapSyncMessage(14), '14 pos anggaran disinkronkan.');
    });

    it('menjelaskan bila belum ada pos', () => {
        assert.equal(rkapSyncMessage(0), 'Belum ada pos anggaran untuk disinkronkan.');
    });
});

describe('parseRkapTahun', () => {
    it('menerima tahun empat digit', () => {
        assert.equal(parseRkapTahun('2026'), 2026);
    });

    it('menolak tahun di luar rentang', () => {
        assert.throws(
            () => parseRkapTahun('1990'),
            (err: Error) => String(err.message).includes(RKAP_MSG.TAHUN),
        );
    });
});
