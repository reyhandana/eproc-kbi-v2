import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EprocFlags } from '../_shared/eprocFlags.js';
import { assertCustomerEnabled, CUSTOMER_MSG, requireText } from './helpers.js';

/** Flags uji dengan customer on/off. */
function flags(customer_enabled: boolean): EprocFlags {
    return {
        plan_type: 'none',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
        prinsip_enabled: false,
        anggaran_enabled: false,
        inventory_enabled: false,
        customer_enabled,
        tte_enabled: false,
        blast_vendor_enabled: false,
        katalog_enabled: true,
    };
}

describe('assertCustomerEnabled', () => {
    it('melempar bila flag off', () => {
        assert.throws(
            () => assertCustomerEnabled(flags(false)),
            (err: Error) => String(err.message).includes(CUSTOMER_MSG.DISABLED),
        );
    });

    it('lolos bila flag on', () => {
        assert.doesNotThrow(() => assertCustomerEnabled(flags(true)));
    });
});

describe('requireText', () => {
    it('memotong spasi dan menolak kosong', () => {
        assert.equal(requireText('  A  '), 'A');
        assert.throws(() => requireText('   '));
    });
});
