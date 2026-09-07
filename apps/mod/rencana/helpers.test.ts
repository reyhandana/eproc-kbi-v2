import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertImportStub,
    assertPlanMutateAllowed,
    assertRencanaTipeMatchesFlag,
    DEFAULT_PLAN_BINDING,
    RENCANA_MSG,
    mapApprovalMatrixError,
    mapInstanceStatusToRencana,
    parsePlanBinding,
    requirePagu,
    requireTahun,
} from './helpers.js';
import type { EprocFlags } from '../_shared/eprocFlags.js';

/** Flags uji dengan plan_type tertentu. */
function flags(plan_type: EprocFlags['plan_type']): EprocFlags {
    return {
        plan_type,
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
    };
}

describe('assertPlanMutateAllowed', () => {
    it('melempar bila plan_type=none', () => {
        assert.throws(
            () => assertPlanMutateAllowed(flags('none')),
            (err: Error) => String(err.message).includes(RENCANA_MSG.PLAN_DISABLED),
        );
    });

    it('lolos bila plan_type aktif', () => {
        assert.doesNotThrow(() => assertPlanMutateAllowed(flags('rup')));
        assert.doesNotThrow(() => assertPlanMutateAllowed(flags('rkat')));
        assert.doesNotThrow(() => assertPlanMutateAllowed(flags('rkap')));
    });
});

describe('assertRencanaTipeMatchesFlag', () => {
    it('menolak tipe yang beda dari flag', () => {
        assert.throws(
            () => assertRencanaTipeMatchesFlag(flags('rup'), 'rkat'),
            (err: Error) => String(err.message).includes(RENCANA_MSG.TIPE_MISMATCH),
        );
    });

    it('menerima tipe yang sama', () => {
        assert.doesNotThrow(() => assertRencanaTipeMatchesFlag(flags('rup'), 'rup'));
    });
});

describe('assertImportStub', () => {
    it('selalu menolak dengan pesan Fase 2', () => {
        assert.throws(
            () => assertImportStub(),
            (err: Error) => String(err.message).includes(RENCANA_MSG.IMPORT_STUB),
        );
    });
});

describe('parsePlanBinding', () => {
    it('default loose bila absen', () => {
        assert.equal(parsePlanBinding({}), DEFAULT_PLAN_BINDING);
        assert.equal(parsePlanBinding(null), DEFAULT_PLAN_BINDING);
    });

    it('membaca strict|loose|multiple', () => {
        assert.equal(parsePlanBinding({ plan_binding: 'strict' }), 'strict');
        assert.equal(parsePlanBinding({ plan_binding: 'multiple' }), 'multiple');
    });
});

describe('mapApprovalMatrixError', () => {
    it('memetakan matrix hilang ke pesan rencana', () => {
        assert.throws(
            () => mapApprovalMatrixError(new Error('ERR_VALIDATE_422: matrix approval tidak ditemukan')),
            (err: Error) => String(err.message).includes(RENCANA_MSG.MATRIX_MISSING),
        );
    });
});

describe('mapInstanceStatusToRencana', () => {
    it('memetakan status terminal', () => {
        assert.equal(mapInstanceStatusToRencana('disetujui'), 'aktif');
        assert.equal(mapInstanceStatusToRencana('ditolak'), 'ditolak');
        assert.equal(mapInstanceStatusToRencana('dikembalikan'), 'draft');
        assert.equal(mapInstanceStatusToRencana('menunggu'), null);
    });
});

describe('requireTahun / requirePagu', () => {
    it('validasi tahun & pagu', () => {
        assert.equal(requireTahun(2026), 2026);
        assert.throws(() => requireTahun(99));
        assert.equal(requirePagu(1000), 1000);
        assert.throws(() => requirePagu(-1));
    });
});
