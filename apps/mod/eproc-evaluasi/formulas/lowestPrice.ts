import { computeHargaOtomatisScores } from './hargaOtomatis.js';
import type { EvaluationFormulaModule, FormulaResult } from './types.js';

/**
 * Rank naik by harga (1 = termurah). nilaiAkhir = harga asli; higherIsBetter=false.
 */
export function rankByLowestPrice(
    items: Array<{ vendorId: string; harga: number }>,
): FormulaResult[] {
    const sorted = [...items]
        .filter((i) => i.vendorId && Number.isFinite(i.harga) && i.harga > 0)
        .sort((a, b) => a.harga - b.harga);

    return sorted.map(({ vendorId, harga }) => ({
        vendorId,
        nilaiAkhir: harga,
        detail: { harga, formula: 'lowest_price' },
    }));
}

/** Formula lowest_price — pintasan UI harga terendah (Stage Architecture §7.3). */
const lowestPrice: EvaluationFormulaModule = {
    code: 'lowest_price',
    name: 'Harga Terendah',
    requiresComponents: false,
    higherIsBetter: false,

    async compute(ctx) {
        const skorHarga = await computeHargaOtomatisScores(ctx.knex, ctx.paketId);
        return rankByLowestPrice(
            skorHarga.map(({ vendorId, harga }) => ({ vendorId, harga })),
        );
    },
};

export default lowestPrice;
