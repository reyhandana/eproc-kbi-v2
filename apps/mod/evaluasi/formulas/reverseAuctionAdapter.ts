import type { Knex } from 'knex';
import type { EvaluationFormulaModule, FormulaResult } from './types.js';

/**
 * Adapter Reverse Auction — baca bid terendah per vendor dari lelang_bid.
 * Bukan rumus baru; ranking by harga lelang (lebih rendah lebih baik).
 */
async function loadLelangBestBids(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<FormulaResult[]> {
    const hasLelang = await knex.schema.hasTable('lelang');
    const hasBid = await knex.schema.hasTable('lelang_bid');
    const hasTahap = await knex.schema.hasTable('paket_tahap');
    if (!hasLelang || !hasBid || !hasTahap) {
        return [];
    }

    const rows = await knex('lelang_bid as b')
        .join('lelang as l', 'l.lelang_id', 'b.lelang_id')
        .join('paket_tahap as pt', 'pt.paket_tahap_id', 'l.paket_tahap_id')
        .where({ 'l.instansi_id': tenantId, 'pt.paket_id': paketId })
        .select('b.vendor_id', 'b.lelang_bid_harga', 'b.lelang_bid_rank');

    const best = new Map<string, { harga: number; rank: number | null }>();
    for (const row of rows as { vendor_id?: string; lelang_bid_harga?: number; lelang_bid_rank?: number }[]) {
        const vendorId = String(row.vendor_id ?? '').trim();
        const harga = Number(row.lelang_bid_harga);
        if (vendorId === '' || !Number.isFinite(harga)) {
            continue;
        }
        const prev = best.get(vendorId);
        if (!prev || harga < prev.harga) {
            best.set(vendorId, { harga, rank: row.lelang_bid_rank ?? null });
        }
    }

    return [...best.entries()]
        .sort((a, b) => a[1].harga - b[1].harga)
        .map(([vendorId, v]) => ({
            vendorId,
            nilaiAkhir: v.harga,
            detail: { formula: 'reverse_auction_lowest', harga: v.harga, lelang_bid_rank: v.rank },
        }));
}

/** Formula adapter harga terendah lelang. */
const reverseAuctionAdapter: EvaluationFormulaModule = {
    code: 'reverse_auction_lowest',
    name: 'Reverse Auction (Harga Terendah Lelang)',
    requiresComponents: false,
    higherIsBetter: false,

    async compute(ctx) {
        return loadLelangBestBids(ctx.knex, ctx.tenantId, ctx.paketId);
    },
};

export default reverseAuctionAdapter;
