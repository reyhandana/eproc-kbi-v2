import type { Knex } from 'knex';

/** Konteks hitung formula evaluasi. */
export type FormulaContext = {
    tenantId: string;
    paketId: string;
    evaluasiMetodeId: string;
    knex: Knex;
};

/** Hasil hitung per vendor. */
export type FormulaResult = {
    vendorId: string;
    nilaiAkhir: number;
    detail: Record<string, unknown>;
};

/** Kontrak plug-in formula (Stage Architecture §7.1). */
export type EvaluationFormulaModule = {
    code: string;
    name: string;
    requiresComponents: boolean;
    higherIsBetter: boolean;
    compute(ctx: FormulaContext): Promise<FormulaResult[]>;
};

/** Skor harga otomatis per vendor. */
export type HargaOtomatisScore = {
    vendorId: string;
    skor: number;
    harga: number;
};
