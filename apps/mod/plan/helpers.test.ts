import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertImportStub,
    assertItemCanDelete,
    assertItemCanSubmit,
    assertItemEditable,
    assertKirimComplete,
    assertPaguUnlocked,
    assertPlanMutateAllowed,
    assertPlanTipeMatchesFlag,
    DEFAULT_PLAN_BINDING,
    parseItemStatus,
    PLAN_MSG,
    mapApprovalMatrixError,
    parsePlanBinding,
    requirePagu,
    requireTahun,
    REQUEST_PLAN_PICKLIST_STATUSES,
    isPlanItemSiap,
    isOrganisasiKodeVisible,
    organisasiKodeChildLike,
    resolvePlanSort,
    formatPlanKode,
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
        katalog_enabled: true,
    };
}

describe('assertPlanMutateAllowed', () => {
    it('melempar bila plan_type=none', () => {
        assert.throws(
            () => assertPlanMutateAllowed(flags('none')),
            (err: Error) => String(err.message).includes(PLAN_MSG.PLAN_DISABLED),
        );
    });

    it('lolos bila plan_type aktif', () => {
        assert.doesNotThrow(() => assertPlanMutateAllowed(flags('rup')));
        assert.doesNotThrow(() => assertPlanMutateAllowed(flags('rkat')));
        assert.doesNotThrow(() => assertPlanMutateAllowed(flags('rkap')));
    });
});

describe('assertPlanTipeMatchesFlag', () => {
    it('menolak tipe yang beda dari flag', () => {
        assert.throws(
            () => assertPlanTipeMatchesFlag(flags('rup'), 'rkat'),
            (err: Error) => String(err.message).includes(PLAN_MSG.TIPE_MISMATCH),
        );
    });

    it('menerima tipe yang sama', () => {
        assert.doesNotThrow(() => assertPlanTipeMatchesFlag(flags('rup'), 'rup'));
    });
});

describe('assertImportStub', () => {
    it('selalu menolak dengan pesan Fase 2', () => {
        assert.throws(
            () => assertImportStub(),
            (err: Error) => String(err.message).includes(PLAN_MSG.IMPORT_STUB),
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
    it('memetakan matrix hilang ke pesan plan', () => {
        assert.throws(
            () => mapApprovalMatrixError(new Error('ERR_VALIDATE_422: matrix approval tidak ditemukan')),
            (err: Error) => String(err.message).includes(PLAN_MSG.MATRIX_MISSING),
        );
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

describe('status paket RUP', () => {
    it('parse draft dan dikirim saja', () => {
        assert.equal(parseItemStatus('draft'), 'draft');
        assert.equal(parseItemStatus('Dikirim'), 'dikirim');
        assert.throws(() => parseItemStatus('aktif'));
        assert.throws(() => parseItemStatus('disetujui'));
    });

    it('ubah hanya draft', () => {
        assert.doesNotThrow(() => assertItemEditable('draft'));
        assert.throws(
            () => assertItemEditable('dikirim'),
            (err: Error) => String(err.message).includes(PLAN_MSG.STATUS_DIKIRIM),
        );
    });

    it('ajukan hanya dari draft', () => {
        assert.doesNotThrow(() => assertItemCanSubmit('draft'));
        assert.throws(
            () => assertItemCanSubmit('dikirim'),
            (err: Error) => String(err.message).includes(PLAN_MSG.STATUS_KIRIM),
        );
    });

    it('hapus hanya draft', () => {
        assert.doesNotThrow(() => assertItemCanDelete('draft'));
        assert.throws(
            () => assertItemCanDelete('dikirim'),
            (err: Error) => String(err.message).includes(PLAN_MSG.STATUS_HAPUS),
        );
    });

    it('pagu terkunci bila saldo berbeda', () => {
        assert.doesNotThrow(() => assertPaguUnlocked(100, 100));
        assert.throws(
            () => assertPaguUnlocked(100, 40),
            (err: Error) => String(err.message).includes(PLAN_MSG.PAGU_LOCKED),
        );
    });

    it('ajukan wajib unit, jenis, metode, dan pagu > 0', () => {
        const ok = {
            plan_item_unit: 'Divisi TI',
            jenis_pengadaan_id: '11111111-1111-4111-8111-111111111111',
            metode_id: '22222222-2222-4222-8222-222222222222',
            plan_item_pagu: 1000,
        };
        assert.throws(
            () => assertKirimComplete({ plan_item_unit: '', jenis_pengadaan_id: null, metode_id: null }),
            (err: Error) => String(err.message).includes(PLAN_MSG.KIRIM_INCOMPLETE),
        );
        assert.throws(() => assertKirimComplete({ ...ok, plan_item_pagu: 0 }), /pagu/i);
        assert.doesNotThrow(() => assertKirimComplete(ok));
    });

    it('picklist request/paket: draft dan dikirim', () => {
        assert.deepEqual([...REQUEST_PLAN_PICKLIST_STATUSES], ['draft', 'dikirim']);
        assert.equal(isPlanItemSiap('draft'), true);
        assert.equal(isPlanItemSiap('dikirim'), true);
        assert.equal(isPlanItemSiap('disetujui'), false);
    });
});

describe('resolvePlanSort', () => {
    it('kunci whitelist + arah', () => {
        assert.deepEqual(resolvePlanSort('pagu', 'desc', true), { column: 'ri.plan_item_pagu', dir: 'desc' });
        assert.deepEqual(resolvePlanSort('NAMA', 'x', true), { column: 'ri.plan_item_nama', dir: 'asc' });
    });
    it('kunci asing / injeksi → null (urutan default)', () => {
        assert.equal(resolvePlanSort('ri.plan_item_nama; drop table plan', 'asc', true), null);
        assert.equal(resolvePlanSort('', 'asc', true), null);
        assert.equal(resolvePlanSort(undefined, undefined, true), null);
    });
    it('jenis tanpa join master → null', () => {
        assert.equal(resolvePlanSort('jenis', 'asc', false), null);
        assert.deepEqual(resolvePlanSort('jenis', 'asc', true), { column: 'jp.jenis_pengadaan_nama', dir: 'asc' });
    });
});

describe('formatPlanKode', () => {
    it('RUP-tahun-urut 4 digit', () => {
        assert.equal(formatPlanKode(2026, 18), 'RUP-2026-0018');
        assert.equal(formatPlanKode(2027, 1), 'RUP-2027-0001');
        assert.equal(formatPlanKode(2026, 12345), 'RUP-2026-12345');
    });
});

describe('isOrganisasiKodeVisible', () => {
    it('1.02 melihat diri dan turunan, bukan cabang 1.01', () => {
        assert.equal(isOrganisasiKodeVisible('1.02', '1.02'), true);
        assert.equal(isOrganisasiKodeVisible('1.02.01', '1.02'), true);
        assert.equal(isOrganisasiKodeVisible('1.02.01.01', '1.02'), true);
        assert.equal(isOrganisasiKodeVisible('1.01.01.01', '1.02'), false);
        assert.equal(isOrganisasiKodeVisible('1.021', '1.02'), false);
        assert.equal(isOrganisasiKodeVisible('1.02', '1.02.01'), false);
    });
    it('pola LIKE turunan lolos wildcard', () => {
        assert.equal(organisasiKodeChildLike('1.02'), '1.02.%');
        assert.equal(organisasiKodeChildLike('1_02%'), '1\\_02\\%.%');
    });
});
