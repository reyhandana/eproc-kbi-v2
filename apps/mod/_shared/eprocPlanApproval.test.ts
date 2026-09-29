import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    isInstanceTerminal,
    mapInstanceStatusToPlanItem,
    PLAN_ITEM_STATUS_SIAP,
    planSyncDecision,
} from './eprocPlanApproval.js';

describe('mapInstanceStatusToPlanItem', () => {
    it('memetakan status terminal instance', () => {
        assert.equal(mapInstanceStatusToPlanItem('disetujui'), 'disetujui');
        assert.equal(mapInstanceStatusToPlanItem('Ditolak'), 'ditolak');
        assert.equal(mapInstanceStatusToPlanItem('dikembalikan'), 'dikembalikan');
    });
    it('belum terminal → null', () => {
        assert.equal(mapInstanceStatusToPlanItem('menunggu'), null);
        assert.equal(mapInstanceStatusToPlanItem(undefined), null);
    });
});

describe('planSyncDecision', () => {
    it('hanya paket menunggu_approval yang disinkronkan', () => {
        assert.equal(planSyncDecision('draft', 'disetujui'), null);
        assert.equal(planSyncDecision('disetujui', 'ditolak'), null);
    });
    it('instance masih berjalan → tidak berubah', () => {
        assert.equal(planSyncDecision('menunggu_approval', 'menunggu'), null);
    });
    it('disetujui mengisi approved_by; ditolak/dikembalikan tidak', () => {
        assert.deepEqual(planSyncDecision('menunggu_approval', 'disetujui'), { next: 'disetujui', setApprovedBy: true });
        assert.deepEqual(planSyncDecision('menunggu_approval', 'ditolak'), { next: 'ditolak', setApprovedBy: false });
        assert.deepEqual(planSyncDecision('menunggu_approval', 'dikembalikan'), {
            next: 'dikembalikan',
            setApprovedBy: false,
        });
    });
});

describe('konstanta & terminal', () => {
    it('status siap = disetujui', () => {
        assert.equal(PLAN_ITEM_STATUS_SIAP, 'disetujui');
    });
    it('isInstanceTerminal', () => {
        assert.equal(isInstanceTerminal('disetujui'), true);
        assert.equal(isInstanceTerminal('menunggu'), false);
    });
});
