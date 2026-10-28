import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    milestoneStepStates,
    resolveRequestMilestoneActiveIndex,
    resolveRequestMilestoneView,
} from './requestMilestone.js';

describe('resolveRequestMilestoneActiveIndex', () => {
    it('default Purchase Request bila tanpa paket', () => {
        assert.equal(resolveRequestMilestoneActiveIndex({ request_status: 'pending' }), 1);
    });

    it('rencana bila masih draft dan terikat plan_item', () => {
        assert.equal(
            resolveRequestMilestoneActiveIndex({ request_status: 'draft', plan_item_id: 'p1' }),
            0,
        );
    });

    it('pengadaan bila ada paket berjalan', () => {
        assert.equal(
            resolveRequestMilestoneActiveIndex({
                request_status: 'disetujui',
                proc_req: [{ proc_req_status: 'berjalan' }],
            }),
            2,
        );
    });

    it('selesai bila semua paket selesai', () => {
        assert.equal(
            resolveRequestMilestoneActiveIndex({
                proc_req: [{ proc_req_status: 'selesai' }, { proc_req_status: 'selesai' }],
            }),
            5,
        );
    });
});

describe('resolveRequestMilestoneView', () => {
    it('rencana menaut ke plan_item bila ada', () => {
        const v = resolveRequestMilestoneView({ plan_item_id: 'p1' }, 'rencana');
        assert.equal(v?.type, 'plan');
        if (v?.type === 'plan') assert.equal(v.plan_item_id, 'p1');
    });

    it('pengadaan menaut ke paket terkait', () => {
        const v = resolveRequestMilestoneView(
            { proc_req: [{ proc_req_id: 'k1', proc_req_status: 'berjalan', proc_req_judul: 'A' }] },
            'pengadaan',
        );
        assert.equal(v?.type, 'paket');
        if (v?.type === 'paket') assert.equal(v.proc_req_id, 'k1');
    });

    it('kosong untuk PR (sudah di halaman ini) dan tahap tanpa data', () => {
        assert.equal(resolveRequestMilestoneView({ request_id: 'r1' }, 'pr'), null);
        assert.equal(resolveRequestMilestoneView({}, 'rencana'), null);
        assert.equal(resolveRequestMilestoneView({}, 'pengadaan'), null);
    });
});

describe('milestoneStepStates', () => {
    it('menandai done / active / upcoming', () => {
        assert.deepEqual(milestoneStepStates(2), ['done', 'done', 'active', 'upcoming', 'upcoming', 'upcoming']);
    });
});
