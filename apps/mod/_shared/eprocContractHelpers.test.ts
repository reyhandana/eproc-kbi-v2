import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertMilestoneWeightsSum100,
    canActivateContractStatus,
    canUpdateContractMetaStatus,
    canVendorAccessContract,
    describeContractAktivitas,
    mapLegacyContractStatus,
    parseContractMetaPatch,
    resolveContractSort,
} from './eprocContractHelpers.js';

describe('mapLegacyContractStatus', () => {
    it('memetakan status penutupan lama ke status pelaksanaan', () => {
        assert.equal(mapLegacyContractStatus('draft'), 'draft');
        assert.equal(mapLegacyContractStatus('berjalan'), 'active');
        assert.equal(mapLegacyContractStatus('selesai'), 'completed');
        assert.equal(mapLegacyContractStatus('dibatalkan'), 'cancelled');
    });

    it('meneruskan status pelaksanaan yang sudah kanonik', () => {
        for (const status of [
            'pending_approval',
            'active',
            'completed',
            'closed',
            'suspended',
            'terminated',
            'expired',
            'cancelled',
        ]) {
            assert.equal(mapLegacyContractStatus(status), status);
        }
    });

    it('menolak status kosong atau tidak dikenal dengan pesan pengguna', () => {
        assert.throws(() => mapLegacyContractStatus(''), /ERR_VALIDATE_422/);
        assert.throws(() => mapLegacyContractStatus('  '), /ERR_VALIDATE_422/);
        assert.throws(() => mapLegacyContractStatus('selesai_administrasi'), /ERR_VALIDATE_422/);
        assert.throws(() => mapLegacyContractStatus(null), /ERR_VALIDATE_422/);
    });
});

describe('assertMilestoneWeightsSum100', () => {
    it('menerima bobot milestone aktif yang berjumlah 100', () => {
        assert.doesNotThrow(() => assertMilestoneWeightsSum100([
            { weight: 40 },
            { weight: 60 },
        ]));
        assert.doesNotThrow(() => assertMilestoneWeightsSum100([
            { weight: '25.5', active: true },
            { weight: 74.5 },
            { weight: 50, active: false },
        ]));
    });

    it('menolak jumlah bukan 100 dengan pesan pengguna', () => {
        assert.throws(
            () => assertMilestoneWeightsSum100([{ weight: 90 }, { weight: 20 }]),
            /ERR_VALIDATE_422:.*100/,
        );
        assert.throws(
            () => assertMilestoneWeightsSum100([]),
            /ERR_VALIDATE_422:.*100/,
        );
        assert.throws(
            () => assertMilestoneWeightsSum100([{ weight: 100, active: false }]),
            /ERR_VALIDATE_422:.*100/,
        );
    });

    it('menolak bobot yang bukan angka atau negatif', () => {
        assert.throws(
            () => assertMilestoneWeightsSum100([{ weight: 'banyak' }]),
            /ERR_VALIDATE_422/,
        );
        assert.throws(
            () => assertMilestoneWeightsSum100([{ weight: -1 }, { weight: 101 }]),
            /ERR_VALIDATE_422/,
        );
    });
});

describe('resolveContractSort', () => {
    it('memetakan kunci whitelist dan menolak kunci asing', () => {
        const join = { hasTitle: true, hasVendor: true, hasUnit: true, hasType: true, hasCurrentValue: true };
        assert.deepEqual(resolveContractSort('status', 'desc', join), { column: 'c.contract_status', dir: 'desc' });
        assert.deepEqual(resolveContractSort('nilai', 'asc', { ...join, hasCurrentValue: false }), {
            column: 'c.contract_nilai',
            dir: 'asc',
        });
        assert.equal(resolveContractSort('vendor', 'asc', { ...join, hasVendor: false }), null);
        assert.equal(resolveContractSort('bukan-kolom', 'asc', join), null);
    });
});

describe('status matrix kontrak', () => {
    it('hanya draft dan menunggu persetujuan yang boleh diaktifkan', () => {
        assert.equal(canActivateContractStatus('draft'), true);
        assert.equal(canActivateContractStatus('pending_approval'), true);
        assert.equal(canActivateContractStatus('active'), false);
        assert.equal(canActivateContractStatus('berjalan'), false);
        assert.equal(canUpdateContractMetaStatus('suspended'), true);
        assert.equal(canUpdateContractMetaStatus('closed'), false);
        assert.equal(canUpdateContractMetaStatus('cancelled'), false);
    });
});

describe('parseContractMetaPatch', () => {
    it('menormalkan isian dan menolak rentang serta nilai liar', () => {
        assert.deepEqual(parseContractMetaPatch({ contract_type: 'Barang', contract_mata_uang: 'idr', contract_title: '  Gedung  ' }), {
            contract_type: 'barang',
            contract_mata_uang: 'IDR',
            contract_title: 'Gedung',
        });
        assert.throws(() => parseContractMetaPatch({}), /ERR_VALIDATE_422/);
        assert.throws(() => parseContractMetaPatch({ payment_method: 'crypto' }), /ERR_VALIDATE_422/);
        assert.throws(
            () => parseContractMetaPatch({ contract_mulai: '2026-02-01', contract_selesai: '2026-01-01' }),
            /ERR_VALIDATE_422/,
        );
        assert.throws(() => parseContractMetaPatch({ owner_unit_id: 'bukan-uuid' }), /ERR_VALIDATE_422/);
    });
});

describe('describeContractAktivitas', () => {
    it('memberi judul aktivasi dan pembaruan data', () => {
        assert.equal(describeContractAktivitas('activate').judul, 'Kontrak diaktifkan');
        assert.equal(describeContractAktivitas('update_meta').ikon, 'pi pi-pencil');
        assert.equal(describeContractAktivitas('lain').judul, 'Aktivitas kontrak');
    });
});

describe('canVendorAccessContract', () => {
    it('mengizinkan hanya bila vendor akun sama dengan vendor kontrak', () => {
        assert.equal(canVendorAccessContract('v-1', 'v-1'), true);
        assert.equal(canVendorAccessContract('v-1', 'v-2'), false);
        assert.equal(canVendorAccessContract('', 'v-1'), false);
        assert.equal(canVendorAccessContract('v-1', null), false);
        assert.equal(canVendorAccessContract(undefined, undefined), false);
    });
});
