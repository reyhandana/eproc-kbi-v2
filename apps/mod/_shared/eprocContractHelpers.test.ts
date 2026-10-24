import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
    assertMilestoneWeightsSum100,
    canVendorAccessContract,
    mapLegacyContractStatus,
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

describe('canVendorAccessContract', () => {
    it('mengizinkan hanya bila vendor akun sama dengan vendor kontrak', () => {
        assert.equal(canVendorAccessContract('v-1', 'v-1'), true);
        assert.equal(canVendorAccessContract('v-1', 'v-2'), false);
        assert.equal(canVendorAccessContract('', 'v-1'), false);
        assert.equal(canVendorAccessContract('v-1', null), false);
        assert.equal(canVendorAccessContract(undefined, undefined), false);
    });
});
