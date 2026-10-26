import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertJustifikasiIfPenunjukan,
    assertStandaloneRequestForm,
    computeSaldoAfterRelease,
    computeSaldoAfterReserve,
    DEFAULT_PLAN_BINDING,
    REQUEST_MSG,
    isMetodePenunjukan,
    mapApprovalMatrixError,
    mapInstanceStatusToRequest,
    parsePlanBinding,
    parseTimOtomatisAmbang,
    requireHps,
    validatePaguBinding,
} from './helpers.js';
import type { EprocFlags } from '../_shared/eprocFlags.js';

/** Flags uji dengan request_form tertentu. */
function flags(partial: Partial<EprocFlags> = {}): EprocFlags {
    return {
        plan_type: 'rup',
        request_form: 'standalone_form',
        verification_model: 'drt_simple',
        contract_closure_pattern: 'po_spk_agreement_bast',
        require_ba_approval: false,
        prinsip_enabled: false,
        anggaran_enabled: false,
        inventory_enabled: false,
        customer_enabled: false,
        tte_enabled: false,
        blast_vendor_enabled: false,
        katalog_enabled: true,
        ...partial,
    };
}

describe('assertStandaloneRequestForm', () => {
    it('lolos standalone_form', () => {
        assert.doesNotThrow(() => assertStandaloneRequestForm(flags()));
    });

    it('menolak embedded_in_letter', () => {
        assert.throws(
            () => assertStandaloneRequestForm(flags({ request_form: 'embedded_in_letter' })),
            (err: Error) => String(err.message).includes(REQUEST_MSG.EMBEDDED_INACTIVE),
        );
    });
});

describe('isMetodePenunjukan / assertJustifikasiIfPenunjukan', () => {
    it('mendeteksi kode penunjukan', () => {
        assert.equal(isMetodePenunjukan('penunjukan-langsung'), true);
        assert.equal(isMetodePenunjukan('PENUNJUKAN'), true);
        assert.equal(isMetodePenunjukan('tender'), false);
    });

    it('mewajibkan justifikasi bila penunjukan', () => {
        assert.throws(
            () => assertJustifikasiIfPenunjukan('penunjukan-langsung', ''),
            (err: Error) => String(err.message).includes(REQUEST_MSG.JUSTIFIKASI_REQUIRED),
        );
        assert.doesNotThrow(() =>
            assertJustifikasiIfPenunjukan('penunjukan-langsung', 'Alasan mendesak'),
        );
        assert.doesNotThrow(() => assertJustifikasiIfPenunjukan('tender', ''));
    });
});

describe('parsePlanBinding / parseTimOtomatisAmbang', () => {
    it('default loose', () => {
        assert.equal(parsePlanBinding({}), DEFAULT_PLAN_BINDING);
        assert.equal(parsePlanBinding(null), DEFAULT_PLAN_BINDING);
    });

    it('membaca strict|loose|multiple', () => {
        assert.equal(parsePlanBinding({ plan_binding: 'strict' }), 'strict');
        assert.equal(parsePlanBinding({ plan_binding: 'multiple' }), 'multiple');
    });

    it('membaca ambang tim otomatis', () => {
        assert.equal(parseTimOtomatisAmbang({ request_hps_tim_otomatis: 500000000 }), 500000000);
        assert.equal(parseTimOtomatisAmbang({}), null);
        assert.equal(parseTimOtomatisAmbang({ request_hps_tim_otomatis: -1 }), null);
    });
});

describe('validatePaguBinding', () => {
    it('skip bila plan_type=none', () => {
        const r = validatePaguBinding({
            planType: 'none',
            planBinding: 'strict',
            hps: 100,
            planItemId: null,
            saldo: null,
        });
        assert.equal(r.ok, true);
        assert.equal(r.shouldReserve, false);
        assert.equal(r.block, false);
    });

    it('strict: blokir tanpa item / HPS > saldo', () => {
        const noItem = validatePaguBinding({
            planType: 'rup',
            planBinding: 'strict',
            hps: 100,
            planItemId: null,
            saldo: 200,
        });
        assert.equal(noItem.block, true);
        assert.equal(noItem.shouldReserve, false);

        const over = validatePaguBinding({
            planType: 'rup',
            planBinding: 'strict',
            hps: 300,
            planItemId: '11111111-1111-4111-8111-111111111111',
            saldo: 200,
        });
        assert.equal(over.block, true);
        assert.ok(String(over.warning).includes(REQUEST_MSG.PAGU_EXCEEDED));
    });

    it('strict: reserve bila HPS ≤ saldo', () => {
        const r = validatePaguBinding({
            planType: 'rkat',
            planBinding: 'strict',
            hps: 100,
            planItemId: '11111111-1111-4111-8111-111111111111',
            saldo: 200,
        });
        assert.equal(r.ok, true);
        assert.equal(r.shouldReserve, true);
        assert.equal(r.block, false);
    });

    it('loose: izinkan HPS > saldo tanpa reserve + warning', () => {
        const r = validatePaguBinding({
            planType: 'rup',
            planBinding: 'loose',
            hps: 300,
            planItemId: '11111111-1111-4111-8111-111111111111',
            saldo: 200,
        });
        assert.equal(r.ok, true);
        assert.equal(r.block, false);
        assert.equal(r.shouldReserve, false);
        assert.ok(r.warning);
    });

    it('multiple MVP: tolak >1 item; satu item seperti strict', () => {
        const multi = validatePaguBinding({
            planType: 'rup',
            planBinding: 'multiple',
            hps: 100,
            planItemId: '11111111-1111-4111-8111-111111111111',
            saldo: 200,
            multipleItemIds: [
                '11111111-1111-4111-8111-111111111111',
                '22222222-2222-4222-8222-222222222222',
            ],
        });
        assert.equal(multi.block, true);
        assert.ok(String(multi.warning).includes(REQUEST_MSG.MULTIPLE_MVP));

        const one = validatePaguBinding({
            planType: 'rup',
            planBinding: 'multiple',
            hps: 100,
            planItemId: '11111111-1111-4111-8111-111111111111',
            saldo: 200,
            multipleItemIds: ['11111111-1111-4111-8111-111111111111'],
        });
        assert.equal(one.ok, true);
        assert.equal(one.shouldReserve, true);
    });
});

describe('reserve / release saldo', () => {
    it('menghitung saldo setelah reserve dan release', () => {
        assert.equal(computeSaldoAfterReserve(500, 120), 380);
        assert.equal(computeSaldoAfterRelease(380, 120), 500);
    });
});

describe('mapInstanceStatusToRequest', () => {
    it('memetakan status terminal', () => {
        assert.equal(mapInstanceStatusToRequest('disetujui'), 'disetujui');
        assert.equal(mapInstanceStatusToRequest('ditolak'), 'ditolak');
        assert.equal(mapInstanceStatusToRequest('dikembalikan'), 'dikembalikan');
        assert.equal(mapInstanceStatusToRequest('menunggu'), null);
    });
});

describe('mapApprovalMatrixError / requireHps', () => {
    it('memetakan matrix hilang', () => {
        assert.throws(
            () => mapApprovalMatrixError(new Error('ERR_VALIDATE_422: matrix approval tidak ditemukan')),
            (err: Error) => String(err.message).includes(REQUEST_MSG.MATRIX_MISSING),
        );
    });

    it('validasi HPS', () => {
        assert.equal(requireHps(10), 10);
        assert.throws(() => requireHps(-1));
        assert.throws(() => requireHps(null));
    });
});
