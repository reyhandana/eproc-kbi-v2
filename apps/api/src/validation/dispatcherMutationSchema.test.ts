import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { sanitizeParamsObject } from './dispatcherMutationSchema.js';

describe('sanitizeParamsObject', () => {
    it('membiarkan Buffer berkas multipart utuh (tidak dihitung sebagai ratusan kunci)', () => {
        const file = Buffer.alloc(5000, 1);
        const out = sanitizeParamsObject({ vendor_id: 'v', file, file_name: 'a.pdf' });
        assert.equal(Buffer.isBuffer(out.file), true);
        assert.equal((out.file as Buffer).length, 5000);
    });

    it('tetap menolak objek biasa dengan terlalu banyak kunci', () => {
        const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`k${i}`, i]));
        assert.throws(() => sanitizeParamsObject({ data: many }), /terlalu banyak/);
    });
});
