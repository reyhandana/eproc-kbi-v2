import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { AppEnv } from '../config/env.js';
import type { FwUserPublicRow } from '../auth/fwUserColumns.js';
import {
    assertDemoModeEnabled,
    buildDemoBootSection,
    isDemoActorUser,
    isDemoModeEnabled,
    resolveDemoImpersonation,
    startDemoImpersonation,
} from './fwDemoMode.js';

/** Stub env demo. */
function envDemo(enabled: boolean): AppEnv {
    return {
        demo: { enabled, username: 'demo' },
    } as AppEnv;
}

/** Stub user publik. */
function user(partial: Partial<FwUserPublicRow> & Pick<FwUserPublicRow, 'user_id' | 'username'>): FwUserPublicRow {
    return {
        nama: partial.nama ?? partial.username,
        email: null,
        no_hp: null,
        nik: null,
        active: 1,
        isadmin: 0,
        avatar: null,
        meta: null,
        param01: null,
        param02: null,
        param03: null,
        param04: null,
        param05: null,
        param06: null,
        param07: null,
        param08: null,
        param09: null,
        param10: null,
        ...partial,
    } as FwUserPublicRow;
}

describe('fwDemoMode — mode ENV mati', () => {
    it('isDemoModeEnabled false bila demo.enabled false', () => {
        assert.equal(isDemoModeEnabled(envDemo(false)), false);
    });

    it('isDemoActorUser selalu false bila mode mati (meski username demo)', () => {
        assert.equal(isDemoActorUser(envDemo(false), user({ user_id: 'd1', username: 'demo' })), false);
    });

    it('assertDemoModeEnabled melempar ERR_RBAC_403 bila mode mati', () => {
        assert.throws(() => assertDemoModeEnabled(envDemo(false)), /ERR_RBAC_403/);
    });

    it('resolveDemoImpersonation tidak elevate meski sesi punya impersonate_user_id', async () => {
        const actor = user({ user_id: 'demo-id', username: 'demo' });
        let cleared = false;
        const chain: Record<string, unknown> = {};
        chain.where = () => chain;
        chain.whereNull = () => chain;
        chain.whereNotNull = () => chain;
        chain.update = async () => {
            cleared = true;

            return 1;
        };
        chain.first = async () => ({ impersonate_user_id: 'admin-id' });

        const knex = Object.assign(() => chain, {
            fn: { now: () => new Date() },
            schema: {
                hasColumn: async () => true,
                hasTable: async () => true,
            },
        }) as unknown as import('knex').Knex;

        const resolved = await resolveDemoImpersonation(knex, envDemo(false), actor, 'sess-1');
        assert.equal(resolved.impersonating, false);
        assert.equal(resolved.isDemoAccount, false);
        assert.equal(resolved.effectiveUser.user_id, 'demo-id');
        assert.equal(cleared, true);
    });

    it('startDemoImpersonation ditolak total bila mode mati', async () => {
        const actor = user({ user_id: 'demo-id', username: 'demo' });
        const knex = {
            schema: { hasColumn: async () => true, hasTable: async () => true },
        } as unknown as import('knex').Knex;

        await assert.rejects(
            () => startDemoImpersonation(knex, envDemo(false), actor, 'sess-1', 'other-id'),
            /ERR_RBAC_403/,
        );
    });

    it('buildDemoBootSection tidak mengirim personas bila mode mati', async () => {
        const actor = user({ user_id: 'demo-id', username: 'demo' });
        const knex = {
            schema: { hasTable: async () => true },
        } as unknown as import('knex').Knex;

        const section = await buildDemoBootSection(knex, envDemo(false), {
            actorUser: actor,
            effectiveUser: actor,
            impersonating: false,
            isDemoAccount: false,
        });
        assert.deepEqual(section, {
            mode_enabled: false,
            is_demo_account: false,
            impersonating: false,
            personas: [],
        });
    });
});

describe('fwDemoMode — mode ENV aktif', () => {
    it('isDemoActorUser true hanya untuk username demo', () => {
        assert.equal(isDemoActorUser(envDemo(true), user({ user_id: 'd1', username: 'demo' })), true);
        assert.equal(isDemoActorUser(envDemo(true), user({ user_id: 'a1', username: 'admin' })), false);
    });
});
