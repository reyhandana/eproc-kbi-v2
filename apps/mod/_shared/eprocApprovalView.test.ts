import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { buildKonseptorApprovalStep, prependKonseptorStep } from './eprocApprovalView.js';

describe('buildKonseptorApprovalStep', () => {
    it('membuat langkah Konseptor untuk request', () => {
        const step = buildKonseptorApprovalStep({
            instanceId: 'inst-1',
            userId: 'budi',
            nama: 'Budi Santoso',
            at: '2026-10-28T01:00:00.000Z',
            tipeDokumen: 'request',
        });
        assert.equal(step.langkah, 'Konseptor');
        assert.equal(step.status, 'diajukan');
        assert.equal(step.approver_user_id, 'budi');
        assert.equal(step.approver_nama, 'Budi Santoso');
        assert.equal(step.urutan, 0);
    });

    it('label Pengusul untuk dokumen selain request', () => {
        const step = buildKonseptorApprovalStep({
            instanceId: 'inst-1',
            userId: 'u1',
            nama: 'Ani',
            at: null,
            tipeDokumen: 'plan',
        });
        assert.equal(step.langkah, 'Pengusul');
    });
});

describe('prependKonseptorStep', () => {
    it('menaruh konseptor di depan langkah persetujuan', () => {
        const konseptor = buildKonseptorApprovalStep({
            instanceId: 'i',
            userId: 'budi',
            nama: 'Budi',
            at: null,
            tipeDokumen: 'request',
        });
        const steps = prependKonseptorStep(
            [{
                approval_tugas_id: 't1',
                urutan: 1,
                approver_user_id: 'kadiv',
                approver_nama: 'Kadiv',
                approver_jabatan_nama: null,
                status: 'menunggu',
                catatan: null,
                langkah: 'Kepala Unit',
                diputuskan_pada: null,
            }],
            konseptor,
        );
        assert.equal(steps.length, 2);
        assert.equal(steps[0]?.langkah, 'Konseptor');
        assert.equal(steps[1]?.langkah, 'Kepala Unit');
    });

    it('tidak menambah jika user konseptor kosong', () => {
        const steps = prependKonseptorStep([], null);
        assert.equal(steps.length, 0);
    });
});
