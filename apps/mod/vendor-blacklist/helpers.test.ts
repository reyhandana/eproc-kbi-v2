import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertBuktiPath,
    BL_MSG,
    labelJenis,
    labelStatus,
    requireJenis,
    resolveBlacklistSort,
    resolvePeriode,
} from './helpers.js';

const vendorId = '11111111-1111-4111-8111-111111111111';

describe('vendor-blacklist helpers', () => {
    it('requireJenis menerima sementara/permanen dan alias', () => {
        assert.equal(requireJenis('sementara'), 'sementara');
        assert.equal(requireJenis('permanent'), 'permanen');
        assert.throws(() => requireJenis(''), (e: Error) => e.message.includes(BL_MSG.JENIS_INVALID));
    });

    it('resolvePeriode: permanen tanpa akhir, sementara wajib akhir', () => {
        assert.deepEqual(resolvePeriode('permanen', '2026-01-02', '2026-02-01'), {
            mulai: '2026-01-02',
            selesai: null,
        });
        assert.deepEqual(resolvePeriode('sementara', '2026-01-02', '2026-03-01'), {
            mulai: '2026-01-02',
            selesai: '2026-03-01',
        });
        assert.throws(() => resolvePeriode('sementara', '2026-01-02', ''), (e: Error) =>
            e.message.includes(BL_MSG.SELESAI_REQUIRED),
        );
        assert.throws(() => resolvePeriode('sementara', '2026-03-01', '2026-01-02'), (e: Error) =>
            e.message.includes(BL_MSG.SELESAI_BEFORE),
        );
    });

    it('assertBuktiPath hanya path unggah penyedia yang sama', () => {
        const ok = `/storage/vendor/${vendorId}/dokumen_1_ab.pdf`;
        assert.equal(assertBuktiPath(vendorId, ok), ok);
        assert.throws(() => assertBuktiPath(vendorId, '/storage/vendor/lain/a.pdf'), (e: Error) =>
            e.message.includes(BL_MSG.BUKTI_INVALID),
        );
        assert.throws(() => assertBuktiPath(vendorId, `/storage/vendor/${vendorId}/../a.pdf`), (e: Error) =>
            e.message.includes(BL_MSG.BUKTI_INVALID),
        );
    });

    it('label dan urutan whitelist', () => {
        assert.equal(labelJenis('permanen'), 'Permanen');
        assert.equal(labelStatus('revoked'), 'Dicabut');
        assert.deepEqual(resolveBlacklistSort('vendor_nama', 'asc'), {
            column: 'v.vendor_nama',
            direction: 'asc',
        });
        assert.deepEqual(resolveBlacklistSort('rahasia', 'asc'), {
            column: 'b.created_at',
            direction: 'asc',
        });
        assert.equal(resolveBlacklistSort('', '').direction, 'desc');
    });
});
