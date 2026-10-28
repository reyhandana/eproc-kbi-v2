import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateCondition, resolveAssigneeUserId, type WfOrgStore } from './eprocWorkflowResolver.js';
import { mapInstanceStatusOut, mapLegacyKeputusan } from './eprocWorkflowEngine.js';
import { workflowKeyForTipeDokumen } from './eprocApproval.js';

/** Store uji: hierarki lewat kode (tanpa parent_id). */
function kodeLineStore(opts?: {
    seen?: Array<{ userId: string; userJabatanId?: string | null }>;
}): WfOrgStore {
    return {
        async requesterAssignment(userId, userJabatanId) {
            opts?.seen?.push({ userId, userJabatanId: userJabatanId ?? null });
            return {
                organisasi_id: 'unit',
                instansi_id: 'ins',
                organisasi_kode: '1.04.02.01',
                jabatan_kode: '1.04.02.01.1000',
                user_jabatan_id: userJabatanId ?? 'uj-primary',
            };
        },
        async getOrganisasi(id) {
            if (id === 'unit') {
                return { organisasi_id: 'unit', parent_id: null, level_sort: 4, organisasi_kode: '1.04.02.01' };
            }
            return null;
        },
        async organisasiAncestorLine() {
            return [
                { organisasi_id: 'unit', parent_id: null, level_sort: 4, organisasi_kode: '1.04.02.01' },
                { organisasi_id: 'div', parent_id: null, level_sort: 3, organisasi_kode: '1.04.02' },
                { organisasi_id: 'dir', parent_id: null, level_sort: 2, organisasi_kode: '1.04' },
            ];
        },
        async levelSort(levelId) {
            if (levelId === 'lv-div') return 3;
            if (levelId === 'lv-dir') return 2;
            return null;
        },
        async kepalaUserId(organisasiId) {
            if (organisasiId === 'unit') return 'kaunit';
            if (organisasiId === 'div') return 'kadiv';
            if (organisasiId === 'dir') return 'kadir';
            return null;
        },
        async jabatanHolderUserId(jabatanId) {
            return jabatanId === 'j-pos' ? 'pejabat' : null;
        },
        async roleUserId(orgUnitId) {
            return orgUnitId === 'org-role' ? 'role-user' : null;
        },
        async jabatanAncestorLine() {
            return [
                { jabatan_id: 'j-self', jabatan_kode: '1.04.02.01.1000', pejabat_user_id: 'requester-1' },
                { jabatan_id: 'j-unit', jabatan_kode: '1.04.02.01', pejabat_user_id: 'atasan-langsung' },
                { jabatan_id: 'j-div', jabatan_kode: '1.04.02', pejabat_user_id: 'kadiv' },
            ];
        },
    };
}

describe('evaluateCondition', () => {
    it('gte amount', () => {
        assert.equal(evaluateCondition({ field: 'amount', operator: 'gte', value: 100 }, { amount: 150 }), true);
        assert.equal(evaluateCondition({ field: 'amount', operator: 'gte', value: 100 }, { amount: 50 }), false);
    });

    it('all compound', () => {
        assert.equal(
            evaluateCondition(
                {
                    all: [
                        { field: 'amount', operator: 'gte', value: 10 },
                        { field: 'currency', operator: 'eq', value: 'IDR' },
                    ],
                },
                { amount: 20, currency: 'IDR' },
            ),
            true,
        );
    });
});

describe('mapLegacyKeputusan', () => {
    it('maps approve verify reject kembali', () => {
        assert.equal(mapLegacyKeputusan('approve'), 'APPROVE');
        assert.equal(mapLegacyKeputusan('verify'), 'VERIFY');
        assert.equal(mapLegacyKeputusan('reject'), 'REJECT');
        assert.equal(mapLegacyKeputusan('kembali'), 'RETURN_FOR_REVISION');
    });
});

describe('mapInstanceStatusOut', () => {
    it('maps terminal outcomes', () => {
        assert.equal(mapInstanceStatusOut('COMPLETED', 'APPROVED'), 'disetujui');
        assert.equal(mapInstanceStatusOut('REJECTED', 'REJECTED'), 'ditolak');
        assert.equal(mapInstanceStatusOut('WAITING_REVISION'), 'dikembalikan');
        assert.equal(mapInstanceStatusOut('RUNNING'), 'menunggu');
    });
});

describe('workflowKeyForTipeDokumen', () => {
    it('maps known document types', () => {
        assert.equal(workflowKeyForTipeDokumen('request'), 'PURCHASE_REQUEST_APPROVAL');
        assert.equal(workflowKeyForTipeDokumen('plan'), 'PLAN_ITEM_APPROVAL');
        assert.equal(workflowKeyForTipeDokumen('vendor_onboarding'), 'VENDOR_ONBOARDING_VERIFICATION');
    });
});

describe('resolveAssigneeUserId', () => {
    it('meneruskan actor_user_jabatan_id ke penempatan pemohon', async () => {
        const seen: Array<{ userId: string; userJabatanId?: string | null }> = [];
        const uid = await resolveAssigneeUserId(
            kodeLineStore({ seen }),
            'requester-1',
            { resolver_type: 'ORIGIN_ORG_HEAD', target_config_json: {} },
            { actor_user_jabatan_id: 'uj-aktif' },
        );
        assert.equal(uid, 'kaunit');
        assert.deepEqual(seen, [{ userId: 'requester-1', userJabatanId: 'uj-aktif' }]);
    });

    it('ANCESTOR_ORG_HEAD memakai jalur kode unit, bukan parent_id', async () => {
        const uid = await resolveAssigneeUserId(
            kodeLineStore(),
            'requester-1',
            { resolver_type: 'ANCESTOR_ORG_HEAD', target_config_json: { organisasi_level_id: 'lv-div' } },
            { origin_unit_id: 'unit', actor_user_jabatan_id: 'uj-aktif' },
        );
        assert.equal(uid, 'kadiv');
    });

    it('ORIGIN_ORG_HEAD memakai kepala unit asal (origin_unit_id), bukan jalur konseptor', async () => {
        const uid = await resolveAssigneeUserId(
            kodeLineStore(),
            'requester-1',
            { resolver_type: 'ORIGIN_ORG_HEAD', target_config_json: {} },
            { origin_unit_id: 'unit', actor_user_jabatan_id: 'uj-aktif' },
        );
        assert.equal(uid, 'kaunit');
    });

    it('REQUESTER_SUPERVISOR memakai atasan pada jalur jabatan konseptor', async () => {
        const uid = await resolveAssigneeUserId(
            kodeLineStore(),
            'requester-1',
            { resolver_type: 'REQUESTER_SUPERVISOR', target_config_json: {} },
            { actor_user_jabatan_id: 'uj-aktif' },
        );
        assert.equal(uid, 'atasan-langsung');
    });

    it('POSITION memakai pemegang jabatan', async () => {
        const uid = await resolveAssigneeUserId(
            kodeLineStore(),
            'requester-1',
            { resolver_type: 'POSITION', target_config_json: { jabatan_id: 'j-pos' } },
            {},
        );
        assert.equal(uid, 'pejabat');
    });
});
