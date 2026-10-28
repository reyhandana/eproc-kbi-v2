import type { Knex } from 'knex';
import type { EvaluationFormulaModule, FormulaResult } from './types.js';

/**
 * Adapter FPPMKL — baca `fppmkl_skor_total` per vendor, map ke FormulaResult.
 * Bukan rumus hitung baru; skor diisi panitia lewat `fppmkl_upsert`.
 */
async function loadFppmklScores(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<FormulaResult[]> {
    const has = await knex.schema.hasTable('fppmkl');
    if (!has) {
        return [];
    }

    const rows = await knex('fppmkl')
        .where({ instansi_id: tenantId, paket_id: paketId })
        .whereNotNull('fppmkl_skor_total')
        .select('vendor_id', 'fppmkl_skor_total', 'fppmkl_status', 'fppmkl_kuesioner');

    const results: FormulaResult[] = [];
    for (const row of rows as {
        vendor_id?: string;
        fppmkl_skor_total?: number;
        fppmkl_status?: string;
        fppmkl_kuesioner?: unknown;
    }[]) {
        const vendorId = String(row.vendor_id ?? '').trim();
        const skor = Number(row.fppmkl_skor_total);
        if (vendorId === '' || !Number.isFinite(skor)) {
            continue;
        }
        results.push({
            vendorId,
            nilaiAkhir: skor,
            detail: {
                formula: 'fppmkl',
                fppmkl_skor_total: skor,
                fppmkl_status: row.fppmkl_status ?? 'draft',
                fppmkl_kuesioner: row.fppmkl_kuesioner ?? null,
            },
        });
    }
    return results;
}

/** Formula adapter FPPMKL — ranking by skor_total (higher is better). */
const fppmklAdapter: EvaluationFormulaModule = {
    code: 'fppmkl',
    name: 'FPPMKL',
    requiresComponents: false,
    higherIsBetter: true,

    async compute(ctx) {
        return loadFppmklScores(ctx.knex, ctx.tenantId, ctx.paketId);
    },
};

export default fppmklAdapter;
