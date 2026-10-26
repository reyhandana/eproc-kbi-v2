import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { EprocFlags } from '../_shared/eprocFlags.js';
import {
    assertInventoryEnabled,
    INVENTORY_MSG,
    nextStockAfterMutasi,
    parseOpnameQty,
    parsePositiveQty,
    requireMutasiTipe,
} from './helpers.js';

/** Flags uji dengan inventory on/off. */
function flags(inventory_enabled: boolean): EprocFlags {
    return {
        plan_type: 'none',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
        prinsip_enabled: false,
        anggaran_enabled: false,
        inventory_enabled,
        customer_enabled: false,
        tte_enabled: false,
        blast_vendor_enabled: false,
        katalog_enabled: true,
    };
}

describe('assertInventoryEnabled', () => {
    it('melempar bila flag off', () => {
        assert.throws(
            () => assertInventoryEnabled(flags(false)),
            (err: Error) => String(err.message).includes(INVENTORY_MSG.DISABLED),
        );
    });

    it('lolos bila flag on', () => {
        assert.doesNotThrow(() => assertInventoryEnabled(flags(true)));
    });
});

describe('nextStockAfterMutasi', () => {
    it('menambah stok pada masuk', () => {
        assert.equal(nextStockAfterMutasi(10, 'masuk', 2.5), 12.5);
    });

    it('mengurangi stok pada keluar', () => {
        assert.equal(nextStockAfterMutasi(10, 'keluar', 3), 7);
    });

    it('menolak keluar yang membuat stok negatif', () => {
        assert.throws(
            () => nextStockAfterMutasi(2, 'keluar', 3),
            (err: Error) => String(err.message).includes(INVENTORY_MSG.STOK_NEGATIF),
        );
    });

    it('mengganti stok pada opname', () => {
        assert.equal(nextStockAfterMutasi(10, 'opname', 4), 4);
        assert.equal(nextStockAfterMutasi(10, 'opname', 0), 0);
    });
});

describe('parse qty / tipe', () => {
    it('qty positif wajib > 0', () => {
        assert.equal(parsePositiveQty(1), 1);
        assert.throws(() => parsePositiveQty(0));
        assert.throws(() => parsePositiveQty(-1));
    });

    it('qty opname boleh 0', () => {
        assert.equal(parseOpnameQty(0), 0);
        assert.throws(() => parseOpnameQty(-1));
    });

    it('tipe mutasi hanya masuk/keluar/opname', () => {
        assert.equal(requireMutasiTipe('masuk'), 'masuk');
        assert.throws(() => requireMutasiTipe('transfer'));
    });
});
