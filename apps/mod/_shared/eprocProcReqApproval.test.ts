import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { procReqSyncDecision } from './eprocProcReqApproval.js';

describe('procReqSyncDecision', () => {
    it('approve (disetujui instance) → published', () => {
        const d = procReqSyncDecision('pending', 'disetujui');
        assert.deepEqual(d, { next: 'published', setApprovedBy: true });
    });

    it('kembali → dikembalikan', () => {
        const d = procReqSyncDecision('pending', 'dikembalikan');
        assert.deepEqual(d, { next: 'dikembalikan', setApprovedBy: false });
    });

    it('tolak → ditolak', () => {
        const d = procReqSyncDecision('pending', 'ditolak');
        assert.deepEqual(d, { next: 'ditolak', setApprovedBy: false });
    });

    it('bukan menunggu → null', () => {
        assert.equal(procReqSyncDecision('draft', 'disetujui'), null);
        assert.equal(procReqSyncDecision('published', 'disetujui'), null);
    });

    it('instance belum terminal → null', () => {
        assert.equal(procReqSyncDecision('pending', 'menunggu'), null);
    });
});
