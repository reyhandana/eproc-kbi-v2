import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    parseBool,
    parseInsertMode,
    peranLabel,
    requirePeran,
    resolveVendorUserSort,
    VENDOR_USER_MSG,
} from './helpers.js';

describe('vendor-user helpers', () => {
    it('parseInsertMode: link vs create', () => {
        assert.equal(parseInsertMode('link'), 'link');
        assert.equal(parseInsertMode('tautkan'), 'link');
        assert.equal(parseInsertMode(undefined), 'link');
        assert.equal(parseInsertMode('create'), 'create');
        assert.equal(parseInsertMode('buat'), 'create');
        assert.throws(() => parseInsertMode('x'), (e: Error) => e.message.includes(VENDOR_USER_MSG.MODE_INVALID));
    });

    it('requirePeran: pic|staff', () => {
        assert.equal(requirePeran('pic'), 'pic');
        assert.equal(requirePeran('staff'), 'staff');
        assert.equal(requirePeran(undefined), 'pic');
        assert.throws(() => requirePeran('admin'), (e: Error) => e.message.includes(VENDOR_USER_MSG.PERAN_INVALID));
    });

    it('parseBool + resolveVendorUserSort + peranLabel', () => {
        assert.equal(parseBool(true), true);
        assert.equal(parseBool('1'), true);
        assert.equal(parseBool(undefined, false), false);
        assert.deepEqual(resolveVendorUserSort('vendor_nama', 'asc'), {
            column: 'v.vendor_nama',
            direction: 'asc',
        });
        assert.deepEqual(resolveVendorUserSort('user_count', 'desc'), {
            column: 'user_count',
            direction: 'desc',
        });
        assert.deepEqual(resolveVendorUserSort('unknown', 'x'), {
            column: 'v.vendor_nama',
            direction: 'asc',
        });
        assert.equal(peranLabel('staff'), 'Staf');
        assert.equal(peranLabel('pic'), 'PIC');
    });
});
