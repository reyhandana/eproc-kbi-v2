import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { REQUEST_TIPE_DOKUMEN, requestSyncDecision } from './eprocRequestApproval.js';

describe('REQUEST_TIPE_DOKUMEN', () => {
    it('nilai engine = request', () => {
        assert.equal(REQUEST_TIPE_DOKUMEN, 'request');
    });
});

describe('requestSyncDecision', () => {
    it('pending + instance disetujui → next disetujui + setApprovedBy + commitReserved', () => {
        assert.deepEqual(requestSyncDecision('pending', 'disetujui'), {
            next: 'disetujui',
            setApprovedBy: true,
            releaseSaldo: false,
            commitReserved: true,
        });
    });
    it('dikirim + ditolak → releaseSaldo', () => {
        assert.deepEqual(requestSyncDecision('dikirim', 'ditolak'), {
            next: 'ditolak',
            setApprovedBy: false,
            releaseSaldo: true,
            commitReserved: false,
        });
    });
    it('pending + dikembalikan → releaseSaldo', () => {
        const d = requestSyncDecision('pending', 'dikembalikan');
        assert.equal(d?.next, 'dikembalikan');
        assert.equal(d?.releaseSaldo, true);
        assert.equal(d?.setApprovedBy, false);
    });
    it('instance masih menunggu → null', () => {
        assert.equal(requestSyncDecision('pending', 'menunggu'), null);
    });
    it('request sudah disetujui → null (jangan overwrite)', () => {
        assert.equal(requestSyncDecision('disetujui', 'ditolak'), null);
    });
    it('draft → null', () => {
        assert.equal(requestSyncDecision('draft', 'disetujui'), null);
    });
});
