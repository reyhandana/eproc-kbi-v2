import { loadUnsealedPenawaranTerakhir } from './hargaOtomatis.js';
import { MD_TABLE } from '../../_shared/eprocMdHelpers.js';
import type { EvaluationFormulaModule, FormulaResult } from './types.js';

/** Input satu vendor untuk hitung HEA-TKDN. */
export type HeaTkdnItem = {
    vendorId: string;
    harga: number;
    tkdn: number | null;
};

/**
 * Normalisasi preferensi maksimal TKDN ke rasio 0–1.
 * Nilai > 1 dianggap persen (mis. 25 → 0,25); ≤ 1 dipakai langsung; null → 1.
 */
export function preferensiTkdnToRatio(preferensiMaks: number | null | undefined): number {
    const raw = preferensiMaks ?? 1;
    if (!Number.isFinite(raw) || raw < 0) {
        return 1;
    }
    return raw > 1 ? raw / 100 : raw;
}

/**
 * Koefisien preferensi: KP = (TKDN/100) × preferensi_maks (rasio).
 * TKDN null dianggap 0.
 */
export function computeKoefisienPreferensi(tkdn: number | null, preferensiMaks: number | null): number {
    const tkdnPct = Number.isFinite(tkdn ?? NaN) ? Math.max(0, Math.min(100, Number(tkdn))) : 0;
    const prefRatio = preferensiTkdnToRatio(preferensiMaks);
    return (tkdnPct / 100) * prefRatio;
}

/**
 * HEA = (1 − KP) × harga; lower is better.
 * Pure — unit test tanpa Knex.
 */
export function computeHeaTkdnPure(params: {
    items: HeaTkdnItem[];
    preferensiMaks: number | null;
}): FormulaResult[] {
    const { items, preferensiMaks } = params;
    const prefRatio = preferensiTkdnToRatio(preferensiMaks);

    return items
        .filter((i) => i.vendorId && Number.isFinite(i.harga) && i.harga > 0)
        .map(({ vendorId, harga, tkdn }) => {
            const kp = computeKoefisienPreferensi(tkdn, preferensiMaks);
            const nilaiAkhir = (1 - kp) * harga;
            return {
                vendorId,
                nilaiAkhir,
                detail: {
                    formula: 'hea_tkdn',
                    harga,
                    tkdn: tkdn ?? 0,
                    preferensi_maks: preferensiMaks ?? 1,
                    preferensi_ratio: prefRatio,
                    kp,
                    hea: nilaiAkhir,
                },
            };
        });
}

/** Formula hea_tkdn — HEA terendah menang (Stage Architecture §7). */
const heaTkdn: EvaluationFormulaModule = {
    code: 'hea_tkdn',
    name: 'HEA-TKDN',
    requiresComponents: false,
    higherIsBetter: false,

    async compute(ctx) {
        const metode = await ctx.knex(MD_TABLE.evaluasiMetode)
            .where({ evaluasi_metode_id: ctx.evaluasiMetodeId })
            .first();
        const preferensiMaks =
            metode &&
            (metode as { evaluasi_metode_preferensi_tkdn_maksimal?: number | null })
                .evaluasi_metode_preferensi_tkdn_maksimal != null
                ? Number(
                      (metode as { evaluasi_metode_preferensi_tkdn_maksimal?: number })
                          .evaluasi_metode_preferensi_tkdn_maksimal,
                  )
                : 1;

        const penawaran = await loadUnsealedPenawaranTerakhir(ctx.knex, ctx.paketId);
        return computeHeaTkdnPure({
            items: penawaran.map((p) => ({
                vendorId: p.vendorId,
                harga: p.harga,
                tkdn: p.tkdn,
            })),
            preferensiMaks,
        });
    },
};

export default heaTkdn;
