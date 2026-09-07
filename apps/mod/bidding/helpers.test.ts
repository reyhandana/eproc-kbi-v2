import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Knex } from 'knex';
import {
    BIDDING_MSG,
    computeMinNextBid,
    extendSelesaiAktual,
    isBidBelowMinimum,
    isWithinRoundWindow,
    maskSealedHarga,
    parseBool,
    parseOptionalHarga,
    resolveVendorId,
    shapeLeaderboard,
    shouldExtendAuction,
    unwrapList,
    validateCeilingHarga,
    validatePerbaikanHarga,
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

describe('isWithinRoundWindow', () => {
    it('null mulai/selesai = selalu dalam jendela', () => {
        assert.equal(isWithinRoundWindow(null, null, new Date('2026-06-15T12:00:00Z')), true);
    });

    it('menolak sebelum mulai / setelah selesai', () => {
        const now = new Date('2026-06-15T12:00:00Z');
        assert.equal(isWithinRoundWindow('2026-06-16T00:00:00Z', null, now), false);
        assert.equal(isWithinRoundWindow(null, '2026-06-14T00:00:00Z', now), false);
        assert.equal(
            isWithinRoundWindow('2026-06-01T00:00:00Z', '2026-06-30T00:00:00Z', now),
            true,
        );
    });
});

describe('validateCeilingHarga / validatePerbaikanHarga', () => {
    it('ceiling: harga ≤ min sebelumnya', () => {
        assert.equal(validateCeilingHarga(100, null), null);
        assert.equal(validateCeilingHarga(100, 100), null);
        assert.ok(validateCeilingHarga(101, 100)?.includes(BIDDING_MSG.CEILING_EXCEEDED));
    });

    it('perbaikan: harga < sendiri sebelumnya', () => {
        assert.equal(validatePerbaikanHarga(90, null), null);
        assert.equal(validatePerbaikanHarga(89, 90), null);
        assert.ok(validatePerbaikanHarga(90, 90)?.includes(BIDDING_MSG.PERBAIKAN_HARGA));
        assert.ok(validatePerbaikanHarga(91, 90)?.includes(BIDDING_MSG.PERBAIKAN_HARGA));
    });
});

describe('maskSealedHarga / parseBool / parseOptionalHarga', () => {
    it('mask harga bila disegel', () => {
        assert.equal(maskSealedHarga({ bidding_submission_harga: 10, bidding_submission_disegel: true }), null);
        assert.equal(maskSealedHarga({ bidding_submission_harga: 10, bidding_submission_disegel: false }), 10);
    });

    it('parse bool & harga', () => {
        assert.equal(parseBool('true'), true);
        assert.equal(parseBool(undefined, false), false);
        assert.equal(parseOptionalHarga(''), null);
        assert.equal(parseOptionalHarga(12.5), 12.5);
        assert.throws(() => parseOptionalHarga(-1));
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

describe('unwrapList / msg', () => {
    it('unwrap + konstanta pesan lelang', () => {
        assert.deepEqual(unwrapList([1]), [1]);
        assert.deepEqual(unwrapList({ result: [2] }), [2]);
        assert.equal(BIDDING_MSG.LELANG_NOT_FOUND, 'Data lelang tidak ditemukan.');
    });
});

describe('lelang decrement / anti-sniping / leaderboard', () => {
    it('menghitung batas bid berikutnya (nominal & persentase)', () => {
        assert.equal(computeMinNextBid(100, 'nominal', 5), 95);
        assert.equal(computeMinNextBid(200, 'persentase', 10), 180);
    });

    it('menolak bid yang tidak di bawah minimum', () => {
        assert.equal(isBidBelowMinimum(94, 95), true);
        assert.equal(isBidBelowMinimum(95, 95), false);
    });

    it('memicu perpanjangan di jendela menit terakhir', () => {
        const end = new Date('2026-09-07T12:00:00Z');
        const now = new Date('2026-09-07T11:55:00Z');
        assert.equal(shouldExtendAuction(end, now, 10), true);
        assert.equal(shouldExtendAuction(end, now, 0), false);
        const extended = extendSelesaiAktual(end, 10);
        assert.equal(extended.toISOString(), '2026-09-07T12:10:00.000Z');
    });

    it('menyembunyikan reserve dan harga dari vendor rank_saja', () => {
        const view = shapeLeaderboard({
            bids: [
                { vendor_id: 'v1', lelang_bid_harga: 90, lelang_bid_rank: 1 },
                { vendor_id: 'v2', lelang_bid_harga: 95, lelang_bid_rank: 2 },
            ],
            mode: 'rank_saja',
            isVendor: true,
            ownVendorId: 'v2',
            hargaPembuka: 100,
            hargaReserve: 70,
        });
        assert.equal(view.harga_reserve, null);
        assert.equal(view.harga_terendah, null);
        assert.equal(view.rank_saya, 2);
        assert.equal(view.bid_saya, 95);
    });
});
