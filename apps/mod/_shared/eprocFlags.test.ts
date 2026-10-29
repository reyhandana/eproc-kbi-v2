import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    assertValidFlags,
    buildTenantConfigJson,
    defaultFlags,
    extractExtensions,
    loadFlags,
    parseFlagsFromJson,
    type EprocFlags,
} from './eprocFlags.js';

const TENANT_UUID = '11111111-1111-4111-8111-111111111111';

/** Nilai default feature flag tenant. */
const EXPECTED_DEFAULTS: EprocFlags = {
    plan_type: 'none',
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
    vendor_activation_min_percent: 90,
};

/** Mock Knex yang mengembalikan baris tenant_config (atau undefined). */
function mockKnexForTenantConfig(row: Record<string, unknown> | undefined): Knex {
    const first = async () => row;
    const where = () => ({ first });
    return ((table: string) => {
        assert.equal(table, 'tenant_config');
        return { where };
    }) as unknown as Knex;
}

describe('defaultFlags', () => {
    it('mengembalikan nilai default feature flag tenant', () => {
        assert.deepEqual(defaultFlags(), EXPECTED_DEFAULTS);
    });
});

describe('parseFlagsFromJson', () => {
    it('menerima enum valid dan boolean', () => {
        const flags = parseFlagsFromJson({
            plan_type: 'rup',
            request_form: 'embedded_in_letter',
            verification_model: 'compliance_review',
            contract_closure_pattern: 'simple_spk',
            require_ba_approval: true,
            prinsip_enabled: true,
            anggaran_enabled: false,
            inventory_enabled: true,
            customer_enabled: false,
            tte_enabled: false,
            blast_vendor_enabled: false,
            katalog_enabled: true,
            plan_binding: 'strict',
        });
        assert.deepEqual(flags, {
            plan_type: 'rup',
            request_form: 'embedded_in_letter',
            verification_model: 'compliance_review',
            contract_closure_pattern: 'simple_spk',
            require_ba_approval: true,
            prinsip_enabled: true,
            anggaran_enabled: false,
            inventory_enabled: true,
            customer_enabled: false,
            tte_enabled: false,
            blast_vendor_enabled: false,
            katalog_enabled: true,
            vendor_activation_min_percent: 90,
        });
    });

    it('mengembalikan null bila boolean prakondisi tidak valid', () => {
        assert.equal(
            parseFlagsFromJson({
                ...EXPECTED_DEFAULTS,
                prinsip_enabled: 'yes',
            }),
            null,
        );
    });

    it('mengembalikan null bila enum tidak valid', () => {
        assert.equal(
            parseFlagsFromJson({
                ...EXPECTED_DEFAULTS,
                plan_type: 'invalid',
            }),
            null,
        );
    });

    it('mengembalikan null bila JSON bukan object', () => {
        assert.equal(parseFlagsFromJson('[]'), null);
        assert.equal(parseFlagsFromJson(null), null);
    });
});

describe('extractExtensions / buildTenantConfigJson', () => {
    it('memisahkan kunci ekstensi dari flags', () => {
        const ext = extractExtensions({
            ...EXPECTED_DEFAULTS,
            plan_binding: 'strict',
        });
        assert.deepEqual(ext, { plan_binding: 'strict' });
        assert.deepEqual(buildTenantConfigJson(EXPECTED_DEFAULTS, ext), {
            plan_binding: 'strict',
            ...EXPECTED_DEFAULTS,
        });
    });
});

describe('assertValidFlags', () => {
    it('melempar ERR_VALIDATE_422 untuk enum invalid', () => {
        assert.throws(
            () => assertValidFlags({ ...EXPECTED_DEFAULTS, plan_type: 'xyz' }),
            /ERR_VALIDATE_422/,
        );
    });
});

describe('loadFlags', () => {
    it('fallback default bila baris tidak ada', async () => {
        const knex = mockKnexForTenantConfig(undefined);
        const flags = await loadFlags(knex, TENANT_UUID);
        assert.deepEqual(flags, EXPECTED_DEFAULTS);
    });

    it('fallback default bila JSON invalid / enum salah', async () => {
        const knex = mockKnexForTenantConfig({
            tenant_config_json: { plan_type: 'bukan-enum', require_ba_approval: false },
        });
        const flags = await loadFlags(knex, TENANT_UUID);
        assert.deepEqual(flags, EXPECTED_DEFAULTS);
    });

    it('mengembalikan flags valid dari baris tenant_config', async () => {
        const stored: EprocFlags = {
            plan_type: 'rkat',
            request_form: 'standalone_form',
            verification_model: 'staged_onboarding',
            contract_closure_pattern: 'legal_handoff',
            require_ba_approval: true,
            prinsip_enabled: true,
            anggaran_enabled: true,
            inventory_enabled: false,
            customer_enabled: false,
            tte_enabled: false,
            blast_vendor_enabled: false,
            katalog_enabled: true,
            vendor_activation_min_percent: 90,
        };
        const knex = mockKnexForTenantConfig({
            tenant_config_json: { ...stored, plan_binding: 'loose' },
        });
        const flags = await loadFlags(knex, TENANT_UUID);
        assert.deepEqual(flags, stored);
    });

    it('fallback default bila tenantId kosong', async () => {
        let queried = false;
        const knex = ((table: string) => {
            queried = true;
            return { where: () => ({ first: async () => undefined }) };
        }) as unknown as Knex;
        const flags = await loadFlags(knex, '  ');
        assert.deepEqual(flags, EXPECTED_DEFAULTS);
        assert.equal(queried, false);
    });
});
