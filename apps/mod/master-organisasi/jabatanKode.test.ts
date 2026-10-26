import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    composeJabatanKode,
    extractNonKepalaSuffix,
    nextNonKepalaSuffix,
    resolveJabatanKode,
} from './jabatanKode.js';

describe('jabatanKode', () => {
    it('kepala memakai kode unit', () => {
        assert.equal(composeJabatanKode('1.01', 1), '1.01');
        assert.deepEqual(resolveJabatanKode({ orgKode: '1.01', statusKepala: 1, jabatanKode: 'x' }), {
            ok: true,
            kode: '1.01',
        });
    });

    it('non-kepala = unit + 4 digit', () => {
        assert.equal(composeJabatanKode('1.01', 0, '1000'), '1.01.1000');
        assert.equal(extractNonKepalaSuffix('1.01', '1.01.1000'), '1000');
        assert.equal(extractNonKepalaSuffix('1.01', '1.01'), null);
    });

    it('suffix berikutnya mulai 1000', () => {
        assert.equal(nextNonKepalaSuffix('1.01', []), '1000');
        assert.equal(nextNonKepalaSuffix('1.01', ['1.01', '1.01.1000', '1.01.1002']), '1003');
    });

    it('resolve non-kepala dari suffix / kode penuh / auto', () => {
        assert.deepEqual(
            resolveJabatanKode({ orgKode: '1.01', statusKepala: 0, jabatanKodeSuffix: '1001' }),
            { ok: true, kode: '1.01.1001' },
        );
        assert.deepEqual(
            resolveJabatanKode({ orgKode: '1.01', statusKepala: 0, jabatanKode: '1.01.1002' }),
            { ok: true, kode: '1.01.1002' },
        );
        assert.deepEqual(
            resolveJabatanKode({
                orgKode: '1.01',
                statusKepala: 0,
                existingKodes: ['1.01', '1.01.1000'],
            }),
            { ok: true, kode: '1.01.1001' },
        );
    });
});
