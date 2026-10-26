import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EprocFlags } from '../_shared/eprocFlags.js';
import {
    assertFlagEnabled,
    mapInstanceStatusToPrakondisi,
    PRAKONDISI_MSG,
} from './helpers.js';

/** Flags uji dengan prakondisi on/off. */
function flags(prinsip_enabled: boolean, anggaran_enabled: boolean): EprocFlags {
    return {
        plan_type: 'none',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
        prinsip_enabled,
        anggaran_enabled,
        inventory_enabled: false,
        customer_enabled: false,
        tte_enabled: false,
        blast_vendor_enabled: false,
        katalog_enabled: true,
    };
}

describe('assertFlagEnabled', () => {
    it('melempar bila prinsip nonaktif', () => {
        assert.throws(
            () => assertFlagEnabled(flags(false, true), 'prinsip'),
            (err: Error) => String(err.message).includes(PRAKONDISI_MSG.PRINSIP_DISABLED),
        );
    });

    it('melempar bila anggaran nonaktif', () => {
        assert.throws(
            () => assertFlagEnabled(flags(true, false), 'anggaran'),
            (err: Error) => String(err.message).includes(PRAKONDISI_MSG.ANGGARAN_DISABLED),
        );
    });

    it('lolos bila flag aktif', () => {
        assert.doesNotThrow(() => assertFlagEnabled(flags(true, false), 'prinsip'));
        assert.doesNotThrow(() => assertFlagEnabled(flags(false, true), 'anggaran'));
    });
});

describe('mapInstanceStatusToPrakondisi', () => {
    it('memetakan status terminal approval', () => {
        assert.equal(mapInstanceStatusToPrakondisi('disetujui'), 'ditandatangani');
        assert.equal(mapInstanceStatusToPrakondisi('ditolak'), 'rejected');
        assert.equal(mapInstanceStatusToPrakondisi('dikembalikan'), 'koreksi');
        assert.equal(mapInstanceStatusToPrakondisi('menunggu'), null);
    });
});
