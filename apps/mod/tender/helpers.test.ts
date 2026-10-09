import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    TENDER_MSG,
    isMetodeTerbuka,
    isPaketStatusPublik,
    kbliIntersects,
    mergeUndanganVendorIds,
    normalizeKbliList,
    requireSkorNonNegatif,
    resolveVendorId,
    unwrapList,
} from './helpers.js';

/** Mock query builder minimal untuk resolveVendorId. */
function mockKnex(opts: {
    hasTable?: Record<string, boolean>;
    vendorUserRow?: Record<string, unknown> | null;
}): Knex {
    const hasTable = opts.hasTable ?? { vendor_user: true };
    const vendorUserRow = opts.vendorUserRow ?? null;

    const makeChain = (table: string) => {
        const chain: Record<string, unknown> = {
            where() {
                return chain;
            },
            orderBy() {
                return chain;
            },
            async first() {
                if (table === 'vendor_user') {
                    return vendorUserRow ?? undefined;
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
    };
    return knexFn;
}

describe('normalizeKbliList / kbliIntersects', () => {
    it('null/empty paket = allow all', () => {
        assert.deepEqual(normalizeKbliList(null), []);
        assert.equal(kbliIntersects(null, ['46100']), true);
        assert.equal(kbliIntersects([], ['46100']), true);
        assert.equal(kbliIntersects('{}', null), true);
    });

    it('irisan non-kosong lolos; kosong tolak', () => {
        assert.equal(kbliIntersects(['46100', '46200'], ['46200']), true);
        assert.equal(kbliIntersects(['46100'], ['99999']), false);
        assert.equal(kbliIntersects(['46100'], []), false);
        assert.equal(kbliIntersects('{46100,46200}', '46200'), true);
    });
});

describe('isMetodeTerbuka / isPaketStatusPublik', () => {
    it('mendeteksi terbuka vs terbatas', () => {
        assert.equal(isMetodeTerbuka('tender-terbuka'), true);
        assert.equal(isMetodeTerbuka('seleksi_umum', 'Seleksi Umum'), true);
        assert.equal(isMetodeTerbuka('lelang'), true);
        assert.equal(isMetodeTerbuka('tender-terbatas'), false);
        assert.equal(isMetodeTerbuka('penunjukan-langsung'), false);
        assert.equal(isMetodeTerbuka('lainnya'), false);
        assert.equal(isMetodeTerbuka('tender', 'Tender'), true);
        assert.equal(isMetodeTerbuka('pengadaan-langsung', 'Pengadaan Langsung'), false);
        assert.equal(isMetodeTerbuka('tender-terbatas', 'Tender Terbatas'), false);
    });

    it('status portal', () => {
        assert.equal(isPaketStatusPublik('published'), true);
        assert.equal(isPaketStatusPublik('berjalan'), true);
        assert.equal(isPaketStatusPublik('draft'), false);
    });
});

describe('mergeUndanganVendorIds', () => {
    it('mengutamakan usulan lalu payload, unik', () => {
        assert.deepEqual(
            mergeUndanganVendorIds({
                fromRequestVendor: ['a', 'b'],
                fromPayload: ['b', 'c', ''],
            }),
            ['a', 'b', 'c'],
        );
    });
});

describe('resolveVendorId', () => {
    it('null bila user kosong / tabel absen / baris absen', async () => {
        assert.equal(await resolveVendorId(mockKnex({}), ''), null);
        assert.equal(await resolveVendorId(mockKnex({ hasTable: { vendor_user: false } }), 'u1'), null);
        assert.equal(await resolveVendorId(mockKnex({ vendorUserRow: null }), 'u1'), null);
    });

    it('mengembalikan vendor_id', async () => {
        const knex = mockKnex({
            vendorUserRow: { vendor_id: '11111111-1111-4111-8111-111111111111', user_id: 'u1' },
        });
        assert.equal(await resolveVendorId(knex, 'u1'), '11111111-1111-4111-8111-111111111111');
    });
});

describe('requireSkorNonNegatif / unwrapList / msg', () => {
    it('skor ≥ 0', () => {
        assert.equal(requireSkorNonNegatif(0), 0);
        assert.equal(requireSkorNonNegatif(12.5), 12.5);
        assert.throws(() => requireSkorNonNegatif(-1), (e: Error) =>
            String(e.message).includes(TENDER_MSG.SKOR_INVALID),
        );
    });

    it('unwrapList + konstanta pesan', () => {
        assert.deepEqual(unwrapList([1]), [1]);
        assert.deepEqual(unwrapList({ result: [2] }), [2]);
        assert.ok(TENDER_MSG.KBLI_MISMATCH);
    });
});
