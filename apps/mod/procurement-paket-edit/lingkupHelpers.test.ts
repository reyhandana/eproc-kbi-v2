import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assignItemKeysExclusive,
    countDistinctJenisPengadaan,
    emptyLingkup,
    mayUseMultiLingkup,
    usedItemKeysExcept,
    validateMultiLingkup,
} from './lingkupHelpers.js';

describe('mayUseMultiLingkup', () => {
    it('hanya true bila ≥ 2 jenis berbeda', () => {
        assert.equal(countDistinctJenisPengadaan([]), 0);
        assert.equal(countDistinctJenisPengadaan(['j1', null, '']), 1);
        assert.equal(mayUseMultiLingkup(['j1', 'j1', '']), false);
        assert.equal(mayUseMultiLingkup(['j1', 'j2']), true);
    });
});

describe('assignItemKeysExclusive', () => {
    it('memindahkan item ke lingkup target dan melepas dari yang lain', () => {
        const rows = [
            emptyLingkup('a', { nama: 'A', item_keys: ['i1', 'i2'] }),
            emptyLingkup('b', { nama: 'B', item_keys: ['i3'] }),
        ];
        const out = assignItemKeysExclusive(rows, 'b', ['i1', 'i3']);
        assert.deepEqual(out.find((r) => r._key === 'a')?.item_keys, ['i2']);
        assert.deepEqual(out.find((r) => r._key === 'b')?.item_keys, ['i1', 'i3']);
    });
});

describe('usedItemKeysExcept', () => {
    it('mengumpulkan kunci dari lingkup lain', () => {
        const rows = [
            emptyLingkup('a', { item_keys: ['i1'] }),
            emptyLingkup('b', { item_keys: ['i2'] }),
        ];
        const used = usedItemKeysExcept(rows, 'b');
        assert.ok(used.has('i1'));
        assert.equal(used.has('i2'), false);
    });
});

describe('validateMultiLingkup', () => {
    it('menolak lingkup tanpa nama / jenis / orphan item', () => {
        assert.match(String(validateMultiLingkup([], [])), /Minimal/);
        assert.match(
            String(
                validateMultiLingkup(
                    [emptyLingkup('a', { nama: '', jenis_pengadaan_id: 'j1', skema_pengikatan: 'po' })],
                    [],
                ),
            ),
            /Nama/,
        );
        assert.match(
            String(
                validateMultiLingkup(
                    [
                        emptyLingkup('a', {
                            nama: 'L1',
                            jenis_pengadaan_id: 'j1',
                            skema_pengikatan: 'po',
                            item_keys: [],
                        }),
                    ],
                    ['i1'],
                ),
            ),
            /Assign|belum masuk/,
        );
        assert.equal(
            validateMultiLingkup(
                [
                    emptyLingkup('a', {
                        nama: 'L1',
                        jenis_pengadaan_id: 'j1',
                        skema_pengikatan: 'spk',
                        item_keys: ['i1'],
                    }),
                ],
                ['i1'],
            ),
            null,
        );
    });
});
