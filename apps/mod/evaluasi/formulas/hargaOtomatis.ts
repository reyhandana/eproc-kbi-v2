import type { Knex } from 'knex';
import type { HargaOtomatisScore } from './types.js';

/**
 * Rumus normalisasi skor harga:
 * skor = (harga_min / harga_vendor) * 100
 */
export function skorHargaOtomatis(hargaMin: number, hargaVendor: number): number {
    if (!Number.isFinite(hargaMin) || !Number.isFinite(hargaVendor) || hargaVendor <= 0) {
        return 0;
    }
    return (hargaMin / hargaVendor) * 100;
}

/**
 * Dari peta harga per vendor → skor + harga_min.
 * Pure — dipakai unit test & compute async.
 */
export function computeHargaOtomatisFromMap(
    hargaByVendor: Map<string, number> | Record<string, number>,
): HargaOtomatisScore[] {
    const entries =
        hargaByVendor instanceof Map
            ? [...hargaByVendor.entries()]
            : Object.entries(hargaByVendor);

    const valid = entries
        .map(([vendorId, harga]) => ({
            vendorId: String(vendorId),
            harga: Number(harga),
        }))
        .filter((r) => r.vendorId !== '' && Number.isFinite(r.harga) && r.harga > 0);

    if (valid.length === 0) {
        return [];
    }

    const hargaMin = Math.min(...valid.map((r) => r.harga));
    return valid.map(({ vendorId, harga }) => ({
        vendorId,
        harga,
        skor: skorHargaOtomatis(hargaMin, harga),
    }));
}

/**
 * Ambil harga unsealed dari ronde harga terakhir yang closed.
 * Sumber: bidding_submission + bidding_ronde (wajib_harga, status closed, disegel=false).
 */
export async function loadUnsealedHargaTerakhir(
    knex: Knex,
    paketId: string,
): Promise<Map<string, number>> {
    const hasSub = await knex.schema.hasTable('bidding_submission');
    const hasRonde = await knex.schema.hasTable('bidding_ronde');
    const hasTahap = await knex.schema.hasTable('paket_tahap');
    if (!hasSub || !hasRonde || !hasTahap) {
        return new Map();
    }

    const rows = await knex('bidding_submission as bs')
        .join('bidding_ronde as br', 'bs.bidding_ronde_id', 'br.bidding_ronde_id')
        .join('paket_tahap as pt', 'br.paket_tahap_id', 'pt.paket_tahap_id')
        .where('pt.paket_id', paketId)
        .andWhere('br.bidding_ronde_wajib_harga', true)
        .andWhere('br.bidding_ronde_status', 'closed')
        .andWhere('bs.bidding_submission_disegel', false)
        .whereNotNull('bs.bidding_submission_harga')
        .select(
            'bs.vendor_id',
            'bs.bidding_submission_harga',
            'br.bidding_ronde_urutan',
        )
        .orderBy('br.bidding_ronde_urutan', 'desc');

    const hargaTerakhirPerVendor = new Map<string, number>();
    for (const row of rows as {
        vendor_id?: unknown;
        bidding_submission_harga?: unknown;
    }[]) {
        const vendorId = String(row.vendor_id ?? '').trim();
        if (vendorId === '' || hargaTerakhirPerVendor.has(vendorId)) {
            continue;
        }
        const harga = Number(row.bidding_submission_harga);
        if (!Number.isFinite(harga) || harga <= 0) {
            continue;
        }
        hargaTerakhirPerVendor.set(vendorId, harga);
    }
    return hargaTerakhirPerVendor;
}

/**
 * Skor harga otomatis dari DB (ronde harga terakhir closed + unsealed).
 */
export async function computeHargaOtomatisScores(
    knex: Knex,
    paketId: string,
): Promise<HargaOtomatisScore[]> {
    const map = await loadUnsealedHargaTerakhir(knex, paketId);
    return computeHargaOtomatisFromMap(map);
}

/** Penawaran unsealed ronde harga terakhir (harga + TKDN). */
export type PenawaranUnsealed = {
    vendorId: string;
    harga: number;
    tkdn: number | null;
};

/**
 * Harga + TKDN unsealed dari ronde harga terakhir yang closed.
 * Sumber sama dengan `loadUnsealedHargaTerakhir` (bidding_submission).
 */
export async function loadUnsealedPenawaranTerakhir(
    knex: Knex,
    paketId: string,
): Promise<PenawaranUnsealed[]> {
    const hasSub = await knex.schema.hasTable('bidding_submission');
    const hasRonde = await knex.schema.hasTable('bidding_ronde');
    const hasTahap = await knex.schema.hasTable('paket_tahap');
    if (!hasSub || !hasRonde || !hasTahap) {
        return [];
    }

    const rows = await knex('bidding_submission as bs')
        .join('bidding_ronde as br', 'bs.bidding_ronde_id', 'br.bidding_ronde_id')
        .join('paket_tahap as pt', 'br.paket_tahap_id', 'pt.paket_tahap_id')
        .where('pt.paket_id', paketId)
        .andWhere('br.bidding_ronde_wajib_harga', true)
        .andWhere('br.bidding_ronde_status', 'closed')
        .andWhere('bs.bidding_submission_disegel', false)
        .whereNotNull('bs.bidding_submission_harga')
        .select(
            'bs.vendor_id',
            'bs.bidding_submission_harga',
            'bs.bidding_submission_tkdn',
            'br.bidding_ronde_urutan',
        )
        .orderBy('br.bidding_ronde_urutan', 'desc');

    const seen = new Set<string>();
    const result: PenawaranUnsealed[] = [];
    for (const row of rows as {
        vendor_id?: unknown;
        bidding_submission_harga?: unknown;
        bidding_submission_tkdn?: unknown;
    }[]) {
        const vendorId = String(row.vendor_id ?? '').trim();
        if (vendorId === '' || seen.has(vendorId)) {
            continue;
        }
        const harga = Number(row.bidding_submission_harga);
        if (!Number.isFinite(harga) || harga <= 0) {
            continue;
        }
        seen.add(vendorId);
        const tkdnRaw = row.bidding_submission_tkdn;
        const tkdn =
            tkdnRaw === null || tkdnRaw === undefined || String(tkdnRaw).trim() === ''
                ? null
                : Number(tkdnRaw);
        result.push({
            vendorId,
            harga,
            tkdn: Number.isFinite(tkdn) ? tkdn : null,
        });
    }
    return result;
}
