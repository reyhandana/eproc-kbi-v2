/** Query live dashboard harga; agregasi defensif dilakukan setelah join tenant-scoped. */

import type { Knex } from 'knex';
import {
    CATATAN_SELISIH_KONTRAK,
    kunciItem,
    parseHargaFilter,
    parseItemIdentity,
    persenCakupan,
    ringkasHarga,
} from './helpers.js';

/** Nama tabel wajib untuk jalur harga penawaran ke kontrak. */
const REQUIRED_TABLES = ['penawaran_rincian', 'bidding_submission', 'bidding_ronde', 'paket_tahap', 'paket', 'contract'];

/** Bentuk baris mentah yang aman untuk agregasi TypeScript. */
type OfferRow = {
    nama: string;
    satuan: string;
    wilayah: string;
    harga: number | null;
    vendor_id: string;
    vendor_nama: string;
    paket_id: string;
    paket_judul: string;
    jenis_pengadaan_id: string;
};

/** Konversi nilai database menjadi angka finite atau null. */
function angka(value: unknown): number | null {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
}

/** Periksa tabel dan kolom wajib agar instalasi parsial tidak melempar query runtime. */
async function inspectSchema(knex: Knex) {
    const tables = Object.fromEntries(await Promise.all(
        [...REQUIRED_TABLES, 'vendor', 'md_jenis_pengadaan', 'contract_item'].map(async (name) => [name, await knex.schema.hasTable(name)]),
    )) as Record<string, boolean>;
    if (!REQUIRED_TABLES.every((name) => tables[name])) return { tables, available: false, priceColumn: null as string | null };
    const requiredColumns = await Promise.all([
        knex.schema.hasColumn('penawaran_rincian', 'rincian_nama'),
        knex.schema.hasColumn('penawaran_rincian', 'rincian_satuan'),
        knex.schema.hasColumn('penawaran_rincian', 'rincian_wilayah'),
        knex.schema.hasColumn('contract', 'contract_mulai'),
        knex.schema.hasColumn('contract', 'paket_id'),
        knex.schema.hasColumn('contract', 'vendor_id'),
    ]);
    const hasActualPrice = await knex.schema.hasColumn('penawaran_rincian', 'rincian_harga_satuan');
    const hasLegacyPrice = await knex.schema.hasColumn('penawaran_rincian', 'rincian_harga');
    const priceColumn = hasActualPrice ? 'rincian_harga_satuan' : hasLegacyPrice ? 'rincian_harga' : null;
    return { tables, available: requiredColumns.every(Boolean) && Boolean(priceColumn), priceColumn };
}

/** Bangun jalur rincian → submission → ronde → tahap → paket → kontrak pemenang. */
function offerQuery(knex: Knex, tenantId: string, priceColumn: string) {
    let query = knex('penawaran_rincian as pr')
        .join('bidding_submission as bs', function joinSubmission() {
            this.on('bs.bidding_submission_id', '=', 'pr.bidding_submission_id').andOn('bs.tenant_id', '=', 'pr.tenant_id');
        })
        .join('bidding_ronde as br', function joinRound() {
            this.on('br.bidding_ronde_id', '=', 'bs.bidding_ronde_id').andOn('br.tenant_id', '=', 'pr.tenant_id');
        })
        .join('paket_tahap as pt', function joinStage() {
            this.on('pt.paket_tahap_id', '=', 'br.paket_tahap_id').andOn('pt.tenant_id', '=', 'pr.tenant_id');
        })
        .join('paket as p', function joinPackage() {
            this.on('p.paket_id', '=', 'pt.paket_id').andOn('p.tenant_id', '=', 'pr.tenant_id');
        })
        .join('contract as c', function joinContract() {
            this.on('c.paket_id', '=', 'p.paket_id')
                .andOn('c.vendor_id', '=', 'bs.vendor_id')
                .andOn('c.tenant_id', '=', 'pr.tenant_id');
        })
        .where('pr.tenant_id', tenantId);
    query = query.select(
        'pr.rincian_nama as nama',
        'pr.rincian_satuan as satuan',
        'pr.rincian_wilayah as wilayah',
        `pr.${priceColumn} as harga`,
        'bs.vendor_id',
        'p.paket_id',
        'p.paket_judul',
        'p.jenis_pengadaan_id',
    );
    return query;
}

/** Terapkan filter tahun kontrak, jenis, dan wilayah menggunakan binding. */
function applyFilter(query: Knex.QueryBuilder, filter: ReturnType<typeof parseHargaFilter>, includeRegion = true) {
    query.andWhereRaw('EXTRACT(YEAR FROM c.contract_mulai) = ?', [filter.tahun]);
    if (filter.jenis_pengadaan_id) query.andWhere('p.jenis_pengadaan_id', filter.jenis_pengadaan_id);
    if (includeRegion) {
        if (filter.wilayah_list.length) query.whereIn(knexTrim(query, 'pr.rincian_wilayah'), filter.wilayah_list);
        else if (filter.wilayah) query.andWhereRaw('trim(pr.rincian_wilayah) = ?', [filter.wilayah]);
    }
    return query;
}

/** Buat ekspresi trim melalui client query yang tetap bebas nilai interpolasi. */
function knexTrim(query: Knex.QueryBuilder, column: string) {
    return query.client.raw(`trim(${column})`);
}

/** Normalisasi hasil query dan tambahkan nama vendor bila tabel tersedia. */
async function selectOffers(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
    includeRegion = true,
): Promise<{ rows: OfferRow[]; available: boolean; tables: Record<string, boolean> }> {
    const filter = parseHargaFilter(params);
    const schema = await inspectSchema(knex);
    if (!schema.available || !schema.priceColumn) return { rows: [], available: false, tables: schema.tables };
    let query = offerQuery(knex, tenantId, schema.priceColumn);
    if (schema.tables.vendor) {
        query = query.leftJoin('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'bs.vendor_id').andOn('v.tenant_id', '=', 'pr.tenant_id');
        }).select(knex.raw(`COALESCE(v.vendor_nama, '') AS vendor_nama`));
    } else {
        query = query.select(knex.raw(`'' AS vendor_nama`));
    }
    const raw = await applyFilter(query, filter, includeRegion) as Record<string, unknown>[];
    return {
        available: true,
        tables: schema.tables,
        rows: raw.map((row) => ({
            nama: String(row.nama ?? '').trim(),
            satuan: String(row.satuan ?? '').trim(),
            wilayah: String(row.wilayah ?? '').trim(),
            harga: angka(row.harga),
            vendor_id: String(row.vendor_id ?? ''),
            vendor_nama: String(row.vendor_nama ?? ''),
            paket_id: String(row.paket_id ?? ''),
            paket_judul: String(row.paket_judul ?? ''),
            jenis_pengadaan_id: String(row.jenis_pengadaan_id ?? ''),
        })),
    };
}

/** Muat opsi tahun, wilayah teks, dan jenis pengadaan yang tersedia. */
export async function getHargaOptionsLive(knex: Knex, tenantId: string) {
    const schema = await inspectSchema(knex);
    if (!schema.available || !schema.priceColumn) {
        return { tahun_options: [], wilayah: [], jenis_pengadaan: [], available: false, data_source: 'live', is_dummy: false };
    }
    const base = offerQuery(knex, tenantId, schema.priceColumn).clearSelect();
    const years = await base.clone().distinct(knex.raw('EXTRACT(YEAR FROM c.contract_mulai)::int AS tahun')).orderBy('tahun', 'desc') as { tahun: number }[];
    const regions = await base.clone().whereNotNull('pr.rincian_wilayah').whereRaw(`trim(pr.rincian_wilayah) <> ''`)
        .distinct(knex.raw('trim(pr.rincian_wilayah) AS wilayah')).orderBy('wilayah') as { wilayah: string }[];
    const kindIds = await base.clone().whereNotNull('p.jenis_pengadaan_id').distinct('p.jenis_pengadaan_id').pluck('p.jenis_pengadaan_id') as string[];
    const kinds = schema.tables.md_jenis_pengadaan && kindIds.length
        ? await knex('md_jenis_pengadaan').where({ tenant_id: tenantId }).whereIn('jenis_pengadaan_id', kindIds)
            .select('jenis_pengadaan_id', 'jenis_pengadaan_nama').orderBy('jenis_pengadaan_nama')
        : [];
    return {
        tahun_options: years.map((row) => Number(row.tahun)).filter(Boolean),
        wilayah: regions.map((row) => row.wilayah),
        jenis_pengadaan: kinds,
        available: true,
        data_source: 'live',
        is_dummy: false,
    };
}

/** Muat KPI, matriks item, dan maksimal 50 masalah kualitas. */
export async function getHargaSummaryLive(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const filter = parseHargaFilter(params);
    const result = await selectOffers(knex, tenantId, params);
    if (!result.available) {
        return {
            filter,
            kpi: { item: 0, wilayah: 0, baris_harga: 0, cakupan_persen: null },
            matrix: [],
            kualitas: { harga_kosong: 0, satuan_kosong: 0, wilayah_kosong: 0, rows: [] },
            available: false,
            data_source: 'live',
            is_dummy: false,
            disclaimer: CATATAN_SELISIH_KONTRAK,
        };
    }
    const groups = new Map<string, { nama: string; satuan: string; rows: OfferRow[] }>();
    const pairsSeen = new Set<string>();
    const pairsFilled = new Set<string>();
    const qualityRows: { nama: string; paket: string; vendor: string; masalah: string }[] = [];
    let hargaKosong = 0;
    let satuanKosong = 0;
    let wilayahKosong = 0;
    for (const row of result.rows) {
        const key = kunciItem(row.nama, row.satuan);
        if (!row.harga || row.harga <= 0) {
            hargaKosong += 1;
            if (qualityRows.length < 50) qualityRows.push({ nama: row.nama || 'Tanpa nama', paket: row.paket_judul, vendor: row.vendor_nama, masalah: 'Harga kosong atau nol' });
        }
        if (!row.satuan) {
            satuanKosong += 1;
            if (qualityRows.length < 50) qualityRows.push({ nama: row.nama || 'Tanpa nama', paket: row.paket_judul, vendor: row.vendor_nama, masalah: 'Satuan kosong' });
        }
        if (!row.wilayah) {
            wilayahKosong += 1;
            if (qualityRows.length < 50) qualityRows.push({ nama: row.nama || 'Tanpa nama', paket: row.paket_judul, vendor: row.vendor_nama, masalah: 'Wilayah kosong' });
        }
        if (!key || !row.wilayah) continue;
        const pair = `${key}::${row.wilayah.toLowerCase()}`;
        pairsSeen.add(pair);
        if (row.harga && row.harga > 0) pairsFilled.add(pair);
        if (row.harga && row.harga > 0) {
            const group = groups.get(key) ?? { nama: row.nama, satuan: row.satuan, rows: [] };
            group.rows.push(row);
            groups.set(key, group);
        }
    }
    const matrix = [...groups].map(([item_key, group]) => {
        const sorted = [...group.rows].sort((a, b) => Number(a.harga) - Number(b.harga));
        const stats = ringkasHarga(group.rows.map((row) => row.harga));
        return {
            item_key,
            nama: group.nama,
            satuan: group.satuan,
            terendah: stats.minimum,
            wilayah_terendah: sorted[0]?.wilayah ?? '',
            rata_rata: stats.rata_rata,
            tertinggi: stats.maksimum,
            wilayah_tertinggi: sorted.at(-1)?.wilayah ?? '',
        };
    }).sort((a, b) => Number(b.rata_rata) - Number(a.rata_rata)).slice(0, filter.matrix_limit);
    return {
        filter,
        kpi: {
            item: groups.size,
            wilayah: new Set(result.rows.filter((row) => Number(row.harga) > 0 && row.wilayah).map((row) => row.wilayah.toLowerCase())).size,
            baris_harga: result.rows.filter((row) => Number(row.harga) > 0).length,
            cakupan_persen: persenCakupan(pairsFilled.size, pairsSeen.size),
        },
        matrix,
        kualitas: { harga_kosong: hargaKosong, satuan_kosong: satuanKosong, wilayah_kosong: wilayahKosong, rows: qualityRows },
        available: true,
        data_source: 'live',
        is_dummy: false,
        disclaimer: CATATAN_SELISIH_KONTRAK,
    };
}

/** Muat perbandingan satu item lintas wilayah. */
export async function getHargaCompareLive(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const identity = parseItemIdentity(params);
    const result = await selectOffers(knex, tenantId, params, false);
    const matching = result.rows.filter((row) => kunciItem(row.nama, row.satuan) === identity.item_key && Number(row.harga) > 0);
    const allAverage = ringkasHarga(matching.map((row) => row.harga)).rata_rata;
    const regions = new Map<string, OfferRow[]>();
    for (const row of matching) regions.set(row.wilayah, [...(regions.get(row.wilayah) ?? []), row]);
    const rows = [...regions].map(([wilayah, offers]) => {
        const stats = ringkasHarga(offers.map((row) => row.harga));
        return { wilayah, ...stats, selisih_rata_rata: stats.rata_rata !== null && allAverage !== null ? stats.rata_rata - allAverage : null };
    }).sort((a, b) => a.wilayah.localeCompare(b.wilayah, 'id'));
    return { item: identity, rata_rata_semua: allAverage, rows, available: result.available, data_source: 'live', is_dummy: false };
}

/** Muat detail item+wilayah serta acuan harga kontrak tahun terpilih. */
export async function getHargaDetailLive(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const identity = parseItemIdentity(params);
    const wilayah = String(params.wilayah ?? '').trim();
    if (!wilayah) {
        const error = new Error('Wilayah wajib dipilih.');
        (error as Error & { code?: string }).code = 'ERR_VALIDATE_422';
        throw error;
    }
    const result = await selectOffers(knex, tenantId, { ...params, wilayah });
    const offers = result.rows.filter((row) => kunciItem(row.nama, row.satuan) === identity.item_key && Number(row.harga) > 0);
    const sorted = [...offers].sort((a, b) => Number(a.harga) - Number(b.harga));
    const stats = ringkasHarga(offers.map((row) => row.harga));
    let contractReference: { rata_rata: number; jumlah: number } | null = null;
    if (result.tables.contract_item) {
        const filter = parseHargaFilter(params);
        const contractRows = await knex('contract_item as ci')
            .join('contract as c', function joinContract() {
                this.on('c.contract_id', '=', 'ci.contract_id').andOn('c.tenant_id', '=', 'ci.tenant_id');
            })
            .where('ci.tenant_id', tenantId)
            .whereRaw('EXTRACT(YEAR FROM c.contract_mulai) = ?', [filter.tahun])
            .whereRaw('lower(trim(ci.contract_item_uraian)) = ?', [identity.nama])
            .whereRaw('lower(trim(ci.contract_item_satuan)) = ?', [identity.satuan])
            .where('ci.contract_item_harga', '>', 0)
            .pluck('ci.contract_item_harga');
        const referenceStats = ringkasHarga(contractRows);
        if (referenceStats.jumlah) contractReference = { rata_rata: referenceStats.rata_rata ?? 0, jumlah: referenceStats.jumlah };
    }
    return {
        item: { ...identity, wilayah },
        statistik: {
            minimum: stats.minimum,
            median: stats.median,
            maksimum: stats.maksimum,
            vendor_minimum: sorted[0]?.vendor_nama ?? '',
            vendor_maksimum: sorted.at(-1)?.vendor_nama ?? '',
        },
        penawaran: offers.map((row) => ({ vendor_nama: row.vendor_nama, paket_judul: row.paket_judul, harga: row.harga })),
        contract_reference: contractReference,
        contract_message: contractReference ? '' : 'Belum ada harga kontrak untuk item ini',
        available: result.available,
        data_source: 'live',
        is_dummy: false,
        disclaimer: CATATAN_SELISIH_KONTRAK,
        caution: 'Spesifikasi, jumlah, dan masa berlaku perlu diperiksa sebelum dipakai.',
    };
}
