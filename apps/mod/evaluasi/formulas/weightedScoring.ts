import { computeHargaOtomatisFromMap, computeHargaOtomatisScores } from './hargaOtomatis.js';
import { MD_TABLE } from '../../_shared/eprocMdHelpers.js';
import type { EvaluationFormulaModule, FormulaResult, HargaOtomatisScore } from './types.js';

/** Komponen metode evaluasi untuk hitung weighted. */
export type WeightedKomponen = {
    evaluasi_metode_komponen_id: string;
    evaluasi_metode_komponen_nama: string;
    evaluasi_metode_komponen_tipe: 'pass_fail' | 'skor' | string;
    evaluasi_metode_komponen_sumber: 'manual' | 'harga_otomatis' | string;
    evaluasi_metode_komponen_bobot: number | null;
};

/** Baris skor manual. */
export type WeightedSkorManual = {
    vendor_id: string;
    evaluasi_metode_komponen_id: string;
    evaluasi_skor_nilai: number;
};

/**
 * Total bobot komponen tipe skor (manual + harga_otomatis).
 * Harus 100 untuk weighted_scoring.
 */
export function totalBobotSkor(komponen: WeightedKomponen[]): number {
    return komponen
        .filter((k) => k.evaluasi_metode_komponen_tipe === 'skor')
        .reduce((sum, k) => sum + Number(k.evaluasi_metode_komponen_bobot ?? 0), 0);
}

/**
 * Hitung weighted scoring murni (tanpa Knex) — unit test.
 * pass_fail nilai 0 → gugur (nilaiAkhir = -1).
 */
export function computeWeightedScoringPure(params: {
    komponen: WeightedKomponen[];
    skorManual: WeightedSkorManual[];
    skorHarga: HargaOtomatisScore[];
}): FormulaResult[] {
    const { komponen, skorManual, skorHarga } = params;
    const komponenManual = komponen.filter((k) => k.evaluasi_metode_komponen_sumber === 'manual');
    const komponenHarga = komponen.filter(
        (k) => k.evaluasi_metode_komponen_sumber === 'harga_otomatis',
    );

    const vendorIds = [
        ...new Set([
            ...skorManual.map((s) => s.vendor_id),
            ...skorHarga.map((s) => s.vendorId),
        ]),
    ].filter(Boolean);

    return vendorIds.map((vendorId) => {
        const skorVendorManual = skorManual.filter((s) => s.vendor_id === vendorId);
        const skorHargaVendor = skorHarga.find((s) => s.vendorId === vendorId);
        const detail: Record<string, unknown> = {};
        let gugur = false;
        let nilaiAkhir = 0;

        for (const k of komponenManual) {
            const s = skorVendorManual.find(
                (x) => x.evaluasi_metode_komponen_id === k.evaluasi_metode_komponen_id,
            );
            const nilai = Number(s?.evaluasi_skor_nilai ?? 0);
            detail[k.evaluasi_metode_komponen_nama] = nilai;

            if (k.evaluasi_metode_komponen_tipe === 'pass_fail' && nilai === 0) {
                gugur = true;
            }
            if (k.evaluasi_metode_komponen_tipe === 'skor') {
                const bobot = Number(k.evaluasi_metode_komponen_bobot ?? 0);
                nilaiAkhir += nilai * (bobot / 100);
            }
        }

        for (const k of komponenHarga) {
            const skorH = skorHargaVendor?.skor ?? 0;
            detail[k.evaluasi_metode_komponen_nama] = skorH;
            const bobot = Number(k.evaluasi_metode_komponen_bobot ?? 0);
            nilaiAkhir += skorH * (bobot / 100);
        }

        return {
            vendorId,
            nilaiAkhir: gugur ? -1 : nilaiAkhir,
            detail: { ...detail, gugur, formula: 'weighted_scoring' },
        };
    });
}

/** Formula weighted_scoring — Σ skor×bobot/100; pass_fail menggugurkan. */
const weightedScoring: EvaluationFormulaModule = {
    code: 'weighted_scoring',
    name: 'Weighted Scoring',
    requiresComponents: true,
    higherIsBetter: true,

    async compute(ctx) {
        const komponenRows = (await ctx.knex(MD_TABLE.evaluasiMetodeKomponen)
            .where({ evaluasi_metode_id: ctx.evaluasiMetodeId })
            .orderBy('evaluasi_metode_komponen_urutan', 'asc')) as WeightedKomponen[];

        const bobot = totalBobotSkor(komponenRows);
        if (Math.abs(bobot - 100) > 0.0001) {
            throw new Error(
                `ERR_VALIDATE_422: Total bobot komponen skor harus 100 (saat ini ${bobot}).`,
            );
        }

        const komponenManual = komponenRows.filter(
            (k) => k.evaluasi_metode_komponen_sumber === 'manual',
        );
        const manualIds = komponenManual.map((k) => k.evaluasi_metode_komponen_id);

        let skorManual: WeightedSkorManual[] = [];
        if (manualIds.length > 0) {
            skorManual = (await ctx.knex('evaluasi_skor')
                .where({ paket_id: ctx.paketId })
                .whereIn('evaluasi_metode_komponen_id', manualIds)
                .select(
                    'vendor_id',
                    'evaluasi_metode_komponen_id',
                    'evaluasi_skor_nilai',
                )) as WeightedSkorManual[];
        }

        const skorHarga = await computeHargaOtomatisScores(ctx.knex, ctx.paketId);

        return computeWeightedScoringPure({
            komponen: komponenRows,
            skorManual,
            skorHarga,
        });
    },
};

export { computeHargaOtomatisFromMap };
export default weightedScoring;
