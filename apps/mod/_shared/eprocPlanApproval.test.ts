import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    describeAktivitas,
    isInstanceTerminal,
    isPlanItemSiap,
    mapInstanceStatusToPlanItem,
    PLAN_ITEM_STATUSES_SIAP,
    planSyncDecision,
} from './eprocPlanApproval.js';

describe('mapInstanceStatusToPlanItem', () => {
    it('memetakan status terminal instance ke draft | dikirim', () => {
        assert.equal(mapInstanceStatusToPlanItem('disetujui'), 'dikirim');
        assert.equal(mapInstanceStatusToPlanItem('Ditolak'), 'draft');
        assert.equal(mapInstanceStatusToPlanItem('dikembalikan'), 'draft');
    });
    it('belum terminal → null', () => {
        assert.equal(mapInstanceStatusToPlanItem('menunggu'), null);
        assert.equal(mapInstanceStatusToPlanItem(undefined), null);
    });
});

describe('planSyncDecision', () => {
    it('hanya paket dikirim yang disinkronkan', () => {
        assert.equal(planSyncDecision('draft', 'disetujui'), null);
        assert.equal(planSyncDecision('dikirim', 'menunggu'), null);
    });
    it('instance disetujui → tetap dikirim + approved_by', () => {
        assert.deepEqual(planSyncDecision('dikirim', 'disetujui'), { next: 'dikirim', setApprovedBy: true });
    });
    it('instance ditolak/dikembalikan → draft', () => {
        assert.deepEqual(planSyncDecision('dikirim', 'ditolak'), { next: 'draft', setApprovedBy: false });
        assert.deepEqual(planSyncDecision('dikirim', 'dikembalikan'), {
            next: 'draft',
            setApprovedBy: false,
        });
    });
});

describe('konstanta & terminal', () => {
    it('status siap = draft atau dikirim', () => {
        assert.deepEqual([...PLAN_ITEM_STATUSES_SIAP], ['draft', 'dikirim']);
        assert.equal(isPlanItemSiap('draft'), true);
        assert.equal(isPlanItemSiap('Dikirim'), true);
        assert.equal(isPlanItemSiap('disetujui'), false);
    });
    it('isInstanceTerminal', () => {
        assert.equal(isInstanceTerminal('disetujui'), true);
        assert.equal(isInstanceTerminal('menunggu'), false);
    });
});

describe('describeAktivitas', () => {
    it('memetakan aksi paket', () => {
        assert.equal(describeAktivitas('insert', null).judul, 'Paket RUP dibuat');
        assert.equal(describeAktivitas('update', null).judul, 'Data RUP diperbarui');
        assert.equal(describeAktivitas('submit', null).judul, 'Diajukan untuk persetujuan');
    });
    it('persetujuan: status paket draft | dikirim', () => {
        assert.equal(
            describeAktivitas('approval_approve', { plan_item_status: 'dikirim' }).judul,
            'Paket tetap Dikirim (persetujuan selesai)',
        );
        assert.equal(
            describeAktivitas('approval_approve', { plan_item_status: 'draft' }).judul,
            'Langkah persetujuan disetujui',
        );
        assert.equal(describeAktivitas('approval_reject', { plan_item_status: 'draft' }).judul, 'Dikembalikan ke Draft');
        assert.equal(describeAktivitas('approval_kembali', { plan_item_status: 'draft' }).judul, 'Dikembalikan ke Draft');
    });
    it('aksi tak dikenal → judul umum', () => {
        assert.equal(describeAktivitas('xyz', undefined).judul, 'Aktivitas paket');
    });
});
