import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    assertVerificationModelActive,
    averageSkorIndikator,
    EPROC_VENDOR_MSG,
    mapDrtSimpleDecision,
    resolveTargetVendorId,
    resolveVendorId,
    unwrapList,
    vendorHasPaketBerjalan,
} from './helpers.js';

/** Mock query builder minimal untuk resolveVendorId / paket. */
function mockKnex(opts: {
    hasTable?: Record<string, boolean>;
    hasColumn?: Record<string, boolean>;
    vendorUserRow?: Record<string, unknown> | null;
    paketRow?: Record<string, unknown> | null;
}): Knex {
    const hasTable = opts.hasTable ?? { vendor_user: true, paket: false };
    const hasColumn = opts.hasColumn ?? {};
    const vendorUserRow = opts.vendorUserRow ?? null;
    const paketRow = opts.paketRow ?? null;

    const makeChain = (table: string) => {
        const state: { where: Record<string, unknown>; whereIn?: { col: string; vals: string[] } } = {
            where: {},
        };
        const chain: Record<string, unknown> = {
            where(w: Record<string, unknown>) {
                state.where = { ...state.where, ...w };
                return chain;
            },
            whereIn(col: string, vals: string[]) {
                state.whereIn = { col, vals };
                return chain;
            },
            orderBy() {
                return chain;
            },
            async first() {
                if (table === 'vendor_user') {
                    return vendorUserRow ?? undefined;
                }
                if (table === 'paket') {
                    return paketRow ?? undefined;
                }
                return undefined;
            },
        };
        return chain;
    };

    const knexFn = ((table: string) => makeChain(table)) as unknown as Knex;
    (knexFn as unknown as { schema: unknown }).schema = {
        async hasTable(name: string) {
            return Boolean(hasTable[name]);
        },
        async hasColumn(table: string, col: string) {
            return Boolean(hasColumn[`${table}.${col}`] ?? hasColumn[col]);
        },
    };
    return knexFn;
}

describe('resolveVendorId', () => {
    it('mengembalikan null bila userId kosong', async () => {
        const knex = mockKnex({});
        assert.equal(await resolveVendorId(knex, ''), null);
        assert.equal(await resolveVendorId(knex, '   '), null);
    });

    it('mengembalikan null bila tabel vendor_user belum ada', async () => {
        const knex = mockKnex({ hasTable: { vendor_user: false } });
        assert.equal(await resolveVendorId(knex, 'user-a'), null);
    });

    it('mengembalikan vendor_id dari baris vendor_user', async () => {
        const knex = mockKnex({
            vendorUserRow: { vendor_id: '11111111-1111-4111-8111-111111111111', user_id: 'user-a' },
        });
        assert.equal(await resolveVendorId(knex, 'user-a'), '11111111-1111-4111-8111-111111111111');
    });

    it('mengembalikan null bila baris tidak ada', async () => {
        const knex = mockKnex({ vendorUserRow: null });
        assert.equal(await resolveVendorId(knex, 'user-b'), null);
    });
});

describe('resolveTargetVendorId (own-data filter)', () => {
    const own = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const other = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    it('aktor own-data memakai ownVendorId dan menolak vendor lain', () => {
        assert.equal(
            resolveTargetVendorId({
                isOwnData: true,
                ownVendorId: own,
                requestedVendorId: null,
            }),
            own,
        );
        assert.throws(
            () =>
                resolveTargetVendorId({
                    isOwnData: true,
                    ownVendorId: own,
                    requestedVendorId: other,
                }),
            /ERR_VALIDATE_422/,
        );
    });

    it('aktor own-data tanpa mapping → not found', () => {
        assert.throws(
            () =>
                resolveTargetVendorId({
                    isOwnData: true,
                    ownVendorId: null,
                    requestedVendorId: null,
                }),
            new RegExp(EPROC_VENDOR_MSG.NOT_FOUND),
        );
    });

    it('staff internal memakai vendor_id dari request', () => {
        assert.equal(
            resolveTargetVendorId({
                isOwnData: false,
                ownVendorId: null,
                requestedVendorId: other,
            }),
            other,
        );
    });
});

describe('assertVerificationModelActive / mapDrtSimpleDecision', () => {
    it('menerima drt_simple', () => {
        assert.doesNotThrow(() => assertVerificationModelActive('drt_simple'));
    });

    it('menolak compliance_review dan staged_onboarding', () => {
        assert.throws(
            () => assertVerificationModelActive('compliance_review'),
            /ERR_VALIDATE_422:.*belum aktif/,
        );
        assert.throws(
            () => assertVerificationModelActive('staged_onboarding'),
            /ERR_VALIDATE_422:.*belum aktif/,
        );
    });

    it('memetakan keputusan approved/rejected', () => {
        assert.deepEqual(mapDrtSimpleDecision('approved'), {
            vendorStatus: 'active',
            verifikasiStatus: 'approved',
        });
        assert.deepEqual(mapDrtSimpleDecision('rejected'), {
            vendorStatus: 'rejected',
            verifikasiStatus: 'rejected',
        });
        assert.throws(() => mapDrtSimpleDecision('maybe'), /ERR_VALIDATE_422/);
    });
});

describe('vendorHasPaketBerjalan', () => {
    it('false bila tabel paket belum ada', async () => {
        const knex = mockKnex({ hasTable: { paket: false } });
        assert.equal(await vendorHasPaketBerjalan(knex, 'v1'), false);
    });

    it('false bila tabel paket ada tapi kolom paket_status belum ada', async () => {
        const knex = mockKnex({
            hasTable: { paket: true },
            hasColumn: { 'paket.vendor_id': true },
            paketRow: { paket_id: 'p1', vendor_id: 'v1' },
        });
        assert.equal(await vendorHasPaketBerjalan(knex, 'v1'), false);
    });

    it('true bila ada baris paket dengan status berjalan', async () => {
        const knex = mockKnex({
            hasTable: { paket: true },
            hasColumn: { 'paket.paket_status': true, 'paket.vendor_id': true },
            paketRow: { paket_id: 'p1', vendor_id: 'v1', paket_status: 'berjalan' },
        });
        assert.equal(await vendorHasPaketBerjalan(knex, 'v1'), true);
    });
});

describe('averageSkorIndikator / unwrapList', () => {
    it('menghitung rata-rata nilai numerik 0–100', () => {
        assert.equal(averageSkorIndikator({ a: 80, b: 100 }), 90);
        assert.equal(averageSkorIndikator({}), null);
    });

    it('menolak skor di luar 0–100', () => {
        assert.throws(() => averageSkorIndikator({ a: 101 }), /ERR_VALIDATE_422/);
        assert.throws(() => averageSkorIndikator({ a: -1 }), new RegExp(EPROC_VENDOR_MSG.SKOR_RANGE));
    });

    it('unwrapList membuka array atau pembungkus', () => {
        assert.deepEqual(unwrapList([{ x: 1 }]), [{ x: 1 }]);
        assert.deepEqual(unwrapList({ result: [{ x: 1 }] }), [{ x: 1 }]);
        assert.deepEqual(unwrapList(null), []);
    });
});
