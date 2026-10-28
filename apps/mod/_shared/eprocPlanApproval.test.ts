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
    it('status siap = draft atau disetujui (approval tidak wajib)', () => {
        assert.deepEqual([...PLAN_ITEM_STATUSES_SIAP], ['draft', 'disetujui']);
        assert.equal(isPlanItemSiap('draft'), true);
        assert.equal(isPlanItemSiap('Disetujui'), true);
        assert.equal(isPlanItemSiap('menunggu_approval'), false);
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
    it('persetujuan: menjadi Disetujui hanya bila status sesudah disetujui', () => {
        assert.equal(
            describeAktivitas('approval_approve', { plan_item_status: 'disetujui' }).judul,
            'Status diubah menjadi Disetujui',
        );
        assert.equal(
            describeAktivitas('approval_approve', { plan_item_status: 'menunggu_approval' }).judul,
            'Langkah persetujuan disetujui',
        );
        assert.equal(describeAktivitas('approval_reject', {}).nada, 'danger');
        assert.equal(describeAktivitas('approval_kembali', {}).judul, 'Status diubah menjadi Revisi');
    });
    it('aksi tak dikenal → judul umum', () => {
        assert.equal(describeAktivitas('xyz', undefined).judul, 'Aktivitas paket');
    });
});
