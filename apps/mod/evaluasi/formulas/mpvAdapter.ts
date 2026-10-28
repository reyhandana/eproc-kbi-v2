import type { Knex } from 'knex';
import type { EvaluationFormulaModule, FormulaResult } from './types.js';

/**
 * Adapter MPV — baca `mpv_skor_total` per vendor, map ke FormulaResult.
 * Bukan rumus hitung baru; skor diisi panitia lewat `mpv_upsert`.
 */
async function loadMpvScores(
    knex: Knex,
    tenantId: string,
    paketId: string,
): Promise<FormulaResult[]> {
    const has = await knex.schema.hasTable('mpv');
    if (!has) {
        return [];
    }

    const rows = await knex('mpv')
        .where({ instansi_id: tenantId, paket_id: paketId })
        .whereNotNull('mpv_skor_total')
        .select('vendor_id', 'mpv_skor_total', 'mpv_status', 'mpv_matriks');

    const results: FormulaResult[] = [];
    for (const row of rows as {
        vendor_id?: string;
        mpv_skor_total?: number;
        mpv_status?: string;
        mpv_matriks?: unknown;
    }[]) {
        const vendorId = String(row.vendor_id ?? '').trim();
        const skor = Number(row.mpv_skor_total);
        if (vendorId === '' || !Number.isFinite(skor)) {
            continue;
        }
        results.push({
            vendorId,
            nilaiAkhir: skor,
            detail: {
                formula: 'mpv',
                mpv_skor_total: skor,
                mpv_status: row.mpv_status ?? 'draft',
                mpv_matriks: row.mpv_matriks ?? null,
            },
        });
    }
    return results;
}

/** Formula adapter MPV — ranking by skor_total (higher is better). */
const mpvAdapter: EvaluationFormulaModule = {
    code: 'mpv',
    name: 'MPV (Matriks Penilaian Vendor)',
    requiresComponents: false,
    higherIsBetter: true,

    async compute(ctx) {
        return loadMpvScores(ctx.knex, ctx.tenantId, ctx.paketId);
    },
};

export default mpvAdapter;
