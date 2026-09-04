import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import { defaultFlags, loadFlags, type EprocFlags } from './eprocFlags.js';

const TENANT_UUID = '11111111-1111-4111-8111-111111111111';

/** Nilai default feature flag tenant sesuai brief Task 3. */
const EXPECTED_DEFAULTS: EprocFlags = {
    plan_type: 'none',
    request_form: 'standalone_form',
    verification_model: 'drt_simple',
    contract_closure_pattern: 'po_spk_agreement_bast',
    require_ba_approval: false,
};

describe('defaultFlags', () => {
    it('mengembalikan nilai default feature flag tenant', () => {
        assert.deepEqual(defaultFlags(), EXPECTED_DEFAULTS);
    });
});

describe('loadFlags', () => {
    it('mengembalikan defaultFlags() tanpa query tenant_config (Plan 04)', async () => {
        let queried = false;

        const knex = ((table: string) => {
            queried = true;
            return {} as ReturnType<Knex>;
        }) as unknown as Knex;

        const flags = await loadFlags(knex, TENANT_UUID);

        assert.deepEqual(flags, EXPECTED_DEFAULTS);
        assert.equal(queried, false, 'loadFlags tidak boleh query DB sebelum Plan 04');
    });
});
