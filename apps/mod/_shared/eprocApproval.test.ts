/**
 * Tes facade approval → WME (pemetaan kunci & keputusan).
 * Integrasi DB penuh dicakup migrasi skrip 371–374 + uji manual submit PR.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { workflowKeyForTipeDokumen } from './eprocApproval.js';
import { mapLegacyKeputusan } from './eprocWorkflowEngine.js';

describe('eprocApproval facade', () => {
    it('workflowKeyForTipeDokumen untuk request/plan/vendor', () => {
        assert.equal(workflowKeyForTipeDokumen('request'), 'PURCHASE_REQUEST_APPROVAL');
        assert.equal(workflowKeyForTipeDokumen('plan'), 'PLAN_ITEM_APPROVAL');
        assert.equal(workflowKeyForTipeDokumen('vendor_onboarding'), 'VENDOR_ONBOARDING_VERIFICATION');
    });

    it('mapLegacyKeputusan', () => {
        assert.equal(mapLegacyKeputusan('approve'), 'APPROVE');
        assert.equal(mapLegacyKeputusan('verify'), 'VERIFY');
        assert.equal(mapLegacyKeputusan('reject'), 'REJECT');
        assert.equal(mapLegacyKeputusan('kembali'), 'RETURN_FOR_REVISION');
    });
});
