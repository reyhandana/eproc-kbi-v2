/**
 * Agregat populasi penyedia untuk dashboard pengadaan. Bukan data milik satu akun.
 */

import type { Knex } from 'knex';
import { parsePageLimit } from '../_shared/fwModuleHelpers.js';
import {
    abaikanStatusPadaScope,
    bucketKlasifikasi,
    insightPopulasi,
    koordinatValid,
    parsePopulasiFilter,
    persenKartu,
    predikatSkor,
    resolveVendorSort,
    type PopulasiFilterScope,
    type PopulasiFilter,
    type PopulasiSummary,
} from './helpers.js';

const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Terapkan filter populasi dengan pengecualian dimensi untuk facet status. */
function applyFilter(q: Knex.QueryBuilder, f: PopulasiFilter, scope: PopulasiFilterScope): void {
    if (f.q) {
        const kw = `%${f.q.replace(/[%_\\]/g, '\\$&')}%`;
        q.where((b) => {
            b.whereILike('v.vendor_nama', kw).orWhereILike('v.vendor_kode', kw);
        });
    }
    if (f.tipe) q.where('v.vendor_tipe', f.tipe);
    if (f.provinsi) q.where('v.vendor_provinsi', f.provinsi);
    if (f.tglFrom) q.where('v.created_at', '>=', f.tglFrom);
    if (f.tglTo) q.where('v.created_at', '<', `${f.tglTo}T23:59:59`);
    if (!abaikanStatusPadaScope(scope) && f.status) q.where('v.vendor_status', f.status);
    if (f.klasifikasi) {
        q.whereRaw(
            `CASE
                WHEN COALESCE(cardinality(v.vendor_klasifikasi_usaha), 0) = 0 THEN 'Lainnya'
                WHEN EXISTS (
                    SELECT 1 FROM unnest(v.vendor_klasifikasi_usaha) k
                    WHERE k ILIKE '%mikro%' OR k ILIKE '%kecil%'
                ) THEN 'Kecil'
                WHEN EXISTS (
                    SELECT 1 FROM unnest(v.vendor_klasifikasi_usaha) k WHERE k ILIKE '%menengah%'
                ) THEN 'Menengah'
                WHEN EXISTS (
                    SELECT 1 FROM unnest(v.vendor_klasifikasi_usaha) k WHERE k ILIKE '%besar%'
                ) THEN 'Besar'
                ELSE 'Lainnya'
            END = ?`,
            [f.klasifikasi],
        );
    }
}

/** Hitung baris vendor pada filter. */
async function countVendors(knex: Knex, tenantId: string, f: PopulasiFilter, scope: PopulasiFilterScope, extra?: (q: Knex.QueryBuilder) => void): Promise<number> {
    const q = knex('vendor as v').where('v.tenant_id', tenantId);
    applyFilter(q, f, scope);
    extra?.(q);
    const row = await q.count<{ n: string }[]>({ n: '*' }).first();
    return Number(row?.n ?? 0);
}

/** Ringkasan populasi penyedia pada tenant. */
export async function getPopulasiSummaryLive(knex: Knex, tenantId: string, params: Record<string, unknown>): Promise<PopulasiSummary> {
    const f = parsePopulasiFilter(params);
    const kosong = await kosongSummary(knex, tenantId, f);
    if (!(await knex.schema.hasTable('vendor'))) return kosong;

    const total = await countVendors(knex, tenantId, f, 'status-facet');
    const terverifikasi = await countVendors(knex, tenantId, f, 'status-facet', (q) => q.where('v.vendor_status', 'active'));
    const dalamVerifikasi = await countVendors(knex, tenantId, f, 'status-facet', (q) => q.whereIn('v.vendor_status', ['draft', 'pending']));
    const nonaktif = await countVendors(knex, tenantId, f, 'status-facet', (q) => q.whereIn('v.vendor_status', ['deactivated', 'rejected']));
    const adaBlacklist = await knex.schema.hasTable('vendor_blacklist');
    const blacklist = await countVendors(knex, tenantId, f, 'status-facet', (q) => {
        q.where((b) => {
            b.where('v.vendor_status', 'blacklisted');
            if (adaBlacklist) {
                b.orWhereRaw(
                    `EXISTS (
                        SELECT 1 FROM vendor_blacklist bl
                        WHERE bl.vendor_id = v.vendor_id AND bl.tenant_id = v.tenant_id
                          AND bl.vendor_blacklist_status = 'active'
                          AND bl.vendor_blacklist_mulai <= CURRENT_DATE
                          AND (bl.vendor_blacklist_selesai IS NULL OR bl.vendor_blacklist_selesai >= CURRENT_DATE)
                    )`,
                );
            }
        });
    });

    const klasRows = await knex('vendor as v')
        .where('v.tenant_id', tenantId)
        .modify((q) => applyFilter(q, f, 'widget'))
        .select('v.vendor_id', 'v.vendor_klasifikasi_usaha');
    const bucketCount = new Map<string, number>([['Kecil', 0], ['Menengah', 0], ['Besar', 0], ['Lainnya', 0]]);
    for (const row of klasRows as { vendor_klasifikasi_usaha?: string[] | null }[]) {
        const arr = Array.isArray(row.vendor_klasifikasi_usaha) ? row.vendor_klasifikasi_usaha : [];
        const buckets = new Set(arr.length ? arr.map((x) => bucketKlasifikasi(x)) : ['Lainnya']);
        for (const b of buckets) bucketCount.set(b, (bucketCount.get(b) ?? 0) + 1);
    }

    const trenRows = await knex('vendor as v')
        .where('v.tenant_id', tenantId)
        .modify((q) => applyFilter(q, f, 'widget'))
        .whereRaw('EXTRACT(YEAR FROM v.created_at) = ?', [f.tahun])
        .select(knex.raw('EXTRACT(MONTH FROM v.created_at)::int as bulan'))
        .count({ jumlah: '*' })
        .groupByRaw('1');
    const trenMap = new Map<number, number>();
    for (const row of trenRows as { bulan: number; jumlah: string }[]) {
        trenMap.set(Number(row.bulan), Number(row.jumlah));
    }
    const tren = BULAN.map((bulan, i) => ({ bulan, jumlah: trenMap.get(i + 1) ?? 0 }));
    const puncak = tren.reduce<{ bulan: string; jumlah: number } | null>((acc, row) => (!acc || row.jumlah > acc.jumlah ? row : acc), null);

    const kontrak = await kontrakPerVendor(knex, tenantId, f);
    const skor = await skorPerVendor(knex, tenantId, f);
    const nama = await namaVendor(knex, tenantId, f);

    const topKontrak = [...kontrak.entries()]
        .sort((a, b) => b[1].nilai - a[1].nilai)
        .slice(0, 10)
        .map(([id, v]) => ({ vendor_id: id, nama: nama.get(id) ?? 'Penyedia', nilai: v.nilai, jumlah: v.jumlah }));

    const kinerjaTop = [...skor.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 10)
        .map(([id, nilai]) => ({
            vendor_id: id,
            nama: nama.get(id) ?? 'Penyedia',
            skor: Math.round(nilai * 10) / 10,
            predikat: predikatSkor(nilai) ?? 'Perlu Perbaikan',
        }));
    const predikatCount = new Map<string, number>();
    for (const nilai of skor.values()) {
        const label = predikatSkor(nilai);
        if (!label) continue;
        predikatCount.set(label, (predikatCount.get(label) ?? 0) + 1);
    }

    const provRows = await knex('vendor as v')
        .where('v.tenant_id', tenantId)
        .modify((q) => applyFilter(q, f, 'widget'))
        .select(knex.raw(`COALESCE(NULLIF(trim(v.vendor_provinsi), ''), 'Provinsi belum diisi') as label`))
        .count({ jumlah: '*' })
        .groupByRaw('1')
        .orderBy('jumlah', 'desc');

    const titikRows = await knex('vendor as v')
        .where('v.tenant_id', tenantId)
        .whereNotNull('v.vendor_latitude')
        .whereNotNull('v.vendor_longitude')
        .whereBetween('v.vendor_latitude', [-90, 90])
        .whereBetween('v.vendor_longitude', [-180, 180])
        .modify((q) => applyFilter(q, f, 'widget'))
        .select('v.vendor_id', 'v.vendor_nama', 'v.vendor_tipe', 'v.vendor_klasifikasi_usaha', 'v.vendor_latitude', 'v.vendor_longitude')
        .limit(200);
    const tanpa = await countVendors(knex, tenantId, f, 'widget', (q) => {
        q.where((b) => {
            b.whereNull('v.vendor_latitude')
                .orWhereNull('v.vendor_longitude')
                .orWhereNotBetween('v.vendor_latitude', [-90, 90])
                .orWhereNotBetween('v.vendor_longitude', [-180, 180]);
        });
    });

    const terbaru = await knex('vendor as v')
        .where('v.tenant_id', tenantId)
        .modify((q) => applyFilter(q, f, 'widget'))
        .orderBy('v.created_at', 'desc')
        .limit(10)
        .select('v.vendor_id', 'v.vendor_nama', 'v.vendor_status', 'v.created_at');

    const aktivitas = (await knex.schema.hasTable('vendor_riwayat'))
        ? await knex('vendor_riwayat as r')
            .join('vendor as v', 'v.vendor_id', 'r.vendor_id')
            .where('r.tenant_id', tenantId)
            .orderBy('r.created_at', 'desc')
            .limit(15)
            .select('r.vendor_riwayat_kejadian', 'r.vendor_riwayat_catatan', 'r.created_at', 'v.vendor_nama')
        : [];

    const kbli = await kbliPage(knex, tenantId, f, params);
    const opsi = await opsiFilter(knex, tenantId);
    const klasifikasiTerbanyak = [...bucketCount.entries()].sort((a, b) => b[1] - a[1])[0] ?? null;
    const provinsiTerbanyak = (provRows as { label: string; jumlah: string }[])[0];

    const transaksi = await topTransaksi(knex, tenantId, kontrak, skor, nama);

    return {
        data_source: 'live',
        is_dummy: false,
        filter: f,
        kartu: {
            total,
            terverifikasi,
            dalam_verifikasi: dalamVerifikasi,
            nonaktif,
            blacklist,
            persen: {
                terverifikasi: persenKartu(terverifikasi, total),
                dalam_verifikasi: persenKartu(dalamVerifikasi, total),
                nonaktif: persenKartu(nonaktif, total),
                blacklist: persenKartu(blacklist, total),
            },
        },
        insight: insightPopulasi({
            total,
            terverifikasi,
            dalamVerifikasi,
            blacklist,
            klasifikasiTerbanyak: klasifikasiTerbanyak ? { label: klasifikasiTerbanyak[0], jumlah: klasifikasiTerbanyak[1] } : null,
            provinsiTerbanyak: provinsiTerbanyak ? { label: String(provinsiTerbanyak.label), jumlah: Number(provinsiTerbanyak.jumlah) } : null,
        }),
        donut_klasifikasi: [...bucketCount.entries()].map(([label, jumlah]) => ({ label, jumlah })),
        donut_status: [
            { label: 'Terverifikasi', jumlah: terverifikasi },
            { label: 'Dalam verifikasi', jumlah: dalamVerifikasi },
            { label: 'Nonaktif', jumlah: nonaktif },
            { label: 'Daftar hitam', jumlah: blacklist },
        ],
        tren_daftar: tren,
        tren_puncak: puncak && puncak.jumlah > 0 ? puncak : null,
        top_kontrak: topKontrak,
        kinerja: {
            tampil: kinerjaTop.length > 0,
            top: kinerjaTop,
            donut: [...predikatCount.entries()].map(([label, jumlah]) => ({ label, jumlah })),
        },
        peta: {
            tanpa_koordinat: tanpa,
            titik: (titikRows as Record<string, unknown>[]).filter((r) => koordinatValid(r.vendor_latitude, r.vendor_longitude)).map((r) => {
                const id = String(r.vendor_id);
                const klas = Array.isArray(r.vendor_klasifikasi_usaha) ? r.vendor_klasifikasi_usaha[0] : '';
                return {
                    vendor_id: id,
                    nama: String(r.vendor_nama ?? ''),
                    tipe: String(r.vendor_tipe ?? ''),
                    klasifikasi: bucketKlasifikasi(klas),
                    jumlah_kontrak: kontrak.get(id)?.jumlah ?? 0,
                    predikat: predikatSkor(skor.get(id) ?? null),
                    lat: Number(r.vendor_latitude),
                    lng: Number(r.vendor_longitude),
                };
            }),
        },
        provinsi: (provRows as { label: string; jumlah: string }[]).map((r) => ({ label: String(r.label), jumlah: Number(r.jumlah) })),
        kbli,
        terbaru: (terbaru as Record<string, unknown>[]).map((r) => ({
            vendor_id: String(r.vendor_id),
            nama: String(r.vendor_nama ?? ''),
            status: labelStatus(String(r.vendor_status ?? '')),
            dibuat: r.created_at ? String(r.created_at) : null,
        })),
        aktivitas: (aktivitas as Record<string, unknown>[]).map((r) => ({
            kejadian: String(r.vendor_riwayat_kejadian ?? ''),
            catatan: String(r.vendor_riwayat_catatan ?? ''),
            waktu: r.created_at ? String(r.created_at) : null,
            vendor_nama: String(r.vendor_nama ?? ''),
        })),
        transaksi,
        opsi,
    };
}

/** Daftar penyedia berhalaman. */
export async function listVendorLive(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const f = parsePopulasiFilter(params);
    const { page, limit, offset } = parsePageLimit(params, 10);
    const sort = resolveVendorSort(params);
    if (!(await knex.schema.hasTable('vendor'))) {
        return { rows: [], total: 0, page, limit };
    }
    const base = knex('vendor as v').where('v.tenant_id', tenantId);
    applyFilter(base, f, 'table');
    const totalRow = await base.clone().count<{ n: string }[]>({ n: '*' }).first();
    const rows = await base.clone().orderBy(sort.column, sort.direction).orderBy('v.vendor_id', 'asc').offset(offset).limit(limit)
        .select(
            'v.vendor_id',
            'v.vendor_kode',
            'v.vendor_nama',
            'v.vendor_status',
            'v.vendor_tipe',
            'v.vendor_provinsi',
            'v.vendor_klasifikasi_usaha',
            'v.created_at',
        );
    return {
        rows: (rows as Record<string, unknown>[]).map((r) => ({
            vendor_id: String(r.vendor_id),
            kode: String(r.vendor_kode ?? ''),
            nama: String(r.vendor_nama ?? ''),
            status: labelStatus(String(r.vendor_status ?? '')),
            tipe: String(r.vendor_tipe ?? ''),
            provinsi: String(r.vendor_provinsi ?? '') || 'Provinsi belum diisi',
            klasifikasi: Array.isArray(r.vendor_klasifikasi_usaha)
                ? [...new Set(r.vendor_klasifikasi_usaha.map((value) => bucketKlasifikasi(value)))].join(', ')
                : 'Lainnya',
            dibuat: r.created_at ? String(r.created_at) : null,
        })),
        total: Number(totalRow?.n ?? 0),
        page,
        limit,
    };
}

/** Opsi filter dari data yang ada. */
export async function opsiFilter(knex: Knex, tenantId: string): Promise<{ provinsi: string[]; tahun: number[] }> {
    if (!(await knex.schema.hasTable('vendor'))) return { provinsi: [], tahun: [new Date().getFullYear()] };
    const prov = await knex('vendor').where({ tenant_id: tenantId }).whereNotNull('vendor_provinsi').distinct('vendor_provinsi').orderBy('vendor_provinsi');
    const tahun = await knex('vendor').where({ tenant_id: tenantId }).whereNotNull('created_at').select(knex.raw('DISTINCT EXTRACT(YEAR FROM created_at)::int as tahun')).orderBy('tahun', 'desc');
    const years = (tahun as { tahun: number }[]).map((r) => Number(r.tahun)).filter((n) => n > 0);
    return {
        provinsi: (prov as { vendor_provinsi: string }[]).map((r) => r.vendor_provinsi).filter(Boolean),
        tahun: years.length ? years : [new Date().getFullYear()],
    };
}

/** Label status untuk pengguna. */
function labelStatus(status: string): string {
    const map: Record<string, string> = {
        draft: 'Draf',
        pending: 'Menunggu',
        active: 'Terverifikasi',
        rejected: 'Ditolak',
        blacklisted: 'Daftar hitam',
        deactivated: 'Nonaktif',
    };
    return map[status] ?? status;
}

/** Nilai kontrak per penyedia, di luar draf dan batal. */
async function kontrakPerVendor(knex: Knex, tenantId: string, f: PopulasiFilter): Promise<Map<string, { jumlah: number; nilai: number }>> {
    const map = new Map<string, { jumlah: number; nilai: number }>();
    if (!(await knex.schema.hasTable('contract'))) return map;
    const rows = await knex('contract as c')
        .join('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'c.vendor_id').andOn('v.tenant_id', '=', 'c.tenant_id');
        })
        .where('c.tenant_id', tenantId)
        .modify((q) => applyFilter(q, f, 'widget'))
        .whereNotIn('c.contract_status', ['cancelled', 'draft'])
        .groupBy('c.vendor_id')
        .select('c.vendor_id')
        .count({ jumlah: '*' })
        .sum({ nilai: knex.raw('COALESCE(c.current_value, c.contract_nilai, 0)') });
    for (const r of rows as { vendor_id: string; jumlah: string; nilai: string }[]) {
        map.set(String(r.vendor_id), { jumlah: Number(r.jumlah), nilai: Number(r.nilai ?? 0) });
    }
    return map;
}

/** Rata-rata skor review final per penyedia. */
async function skorPerVendor(knex: Knex, tenantId: string, f: PopulasiFilter): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (!(await knex.schema.hasTable('vendor_performance_review'))) return map;
    const rows = await knex('vendor_performance_review as r')
        .join('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'r.vendor_id').andOn('v.tenant_id', '=', 'r.tenant_id');
        })
        .where({ 'r.tenant_id': tenantId, 'r.review_status': 'finalized' })
        .modify((q) => applyFilter(q, f, 'widget'))
        .whereNotNull('r.total_score')
        .groupBy('r.vendor_id')
        .select('r.vendor_id')
        .avg({ skor: 'r.total_score' });
    for (const r of rows as { vendor_id: string; skor: string }[]) {
        map.set(String(r.vendor_id), Number(r.skor));
    }
    return map;
}

/** Nama penyedia pada tenant. */
async function namaVendor(knex: Knex, tenantId: string, f: PopulasiFilter): Promise<Map<string, string>> {
    const rows = await knex('vendor as v').where('v.tenant_id', tenantId).modify((q) => applyFilter(q, f, 'widget')).select('v.vendor_id', 'v.vendor_nama');
    return new Map((rows as { vendor_id: string; vendor_nama: string }[]).map((r) => [String(r.vendor_id), r.vendor_nama]));
}

/** Sepuluh penyedia bernilai kontrak tertinggi plus tren enam bulan. */
async function topTransaksi(
    knex: Knex,
    tenantId: string,
    kontrak: Map<string, { jumlah: number; nilai: number }>,
    skor: Map<string, number>,
    nama: Map<string, string>,
): Promise<PopulasiSummary['transaksi']> {
    const top = [...kontrak.entries()].sort((a, b) => b[1].nilai - a[1].nilai).slice(0, 10);
    const ids = top.map(([id]) => id);
    const tren = new Map<string, number[]>();
    for (const id of ids) tren.set(id, [0, 0, 0, 0, 0, 0]);
    if (ids.length && (await knex.schema.hasTable('contract'))) {
        const rows = await knex('contract')
            .where({ tenant_id: tenantId })
            .whereIn('vendor_id', ids)
            .whereNotIn('contract_status', ['cancelled', 'draft'])
            .whereNotNull('contract_mulai')
            .whereRaw(`contract_mulai >= date_trunc('month', now()) - interval '5 months'`)
            .select('vendor_id', knex.raw(`EXTRACT(MONTH FROM contract_mulai)::int as bulan`), knex.raw('COALESCE(current_value, contract_nilai, 0) as nilai'));
        const now = new Date();
        const months: number[] = [];
        for (let i = 5; i >= 0; i -= 1) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push(d.getMonth() + 1);
        }
        for (const r of rows as { vendor_id: string; bulan: number; nilai: string }[]) {
            const arr = tren.get(String(r.vendor_id));
            const idx = months.indexOf(Number(r.bulan));
            if (arr && idx >= 0) arr[idx] += Number(r.nilai ?? 0);
        }
    }
    return top.map(([id, v]) => ({
        vendor_id: id,
        nama: nama.get(id) ?? 'Penyedia',
        jumlah: v.jumlah,
        nilai: v.nilai,
        predikat: predikatSkor(skor.get(id) ?? null),
        tren: tren.get(id) ?? [0, 0, 0, 0, 0, 0],
    }));
}

/** Bidang usaha (KBLI) berhalaman. */
async function kbliPage(knex: Knex, tenantId: string, f: PopulasiFilter, params: Record<string, unknown>): Promise<PopulasiSummary['kbli']> {
    const { page, limit, offset } = parsePageLimit({ page: params.kbli_page, limit: params.kbli_limit ?? 8 }, 8);
    if (!(await knex.schema.hasTable('vendor_detail'))) return { rows: [], total: 0, page, limit };
    const filtered = knex('vendor as v').where('v.tenant_id', tenantId).modify((q) => applyFilter(q, f, 'widget')).select('v.vendor_id');
    const base = knex('vendor_detail as d')
        .joinRaw('CROSS JOIN LATERAL unnest(COALESCE(d.vendor_kbli, ARRAY[]::varchar[])) AS kode')
        .where('d.tenant_id', tenantId)
        .whereIn('d.vendor_id', filtered)
        .groupBy('kode');
    const totalRow = await knex.from(base.clone().select('kode').as('k')).count<{ n: string }[]>({ n: '*' }).first();
    const rows = await base.clone().select('kode').count({ jumlah: '*' }).orderBy('jumlah', 'desc').offset(offset).limit(limit);
    const kodeList = (rows as { kode: string }[]).map((r) => r.kode);
    const nama = new Map<string, string>();
    if (kodeList.length && (await knex.schema.hasTable('md_kbli'))) {
        const md = await knex('md_kbli').where({ tenant_id: tenantId }).whereIn('kbli_kode', kodeList).select('kbli_kode', 'kbli_nama');
        for (const r of md as { kbli_kode: string; kbli_nama: string }[]) nama.set(r.kbli_kode, r.kbli_nama);
    }
    return {
        rows: (rows as { kode: string; jumlah: string }[]).map((r) => ({
            kode: r.kode,
            nama: nama.get(r.kode) ?? r.kode,
            jumlah: Number(r.jumlah),
        })),
        total: Number(totalRow?.n ?? 0),
        page,
        limit,
    };
}

/** Ringkasan kosong bila tabel penyedia belum ada. */
async function kosongSummary(knex: Knex, tenantId: string, f: PopulasiFilter): Promise<PopulasiSummary> {
    const opsi = await opsiFilter(knex, tenantId);
    return {
        data_source: 'live',
        is_dummy: false,
        filter: f,
        kartu: {
            total: 0,
            terverifikasi: 0,
            dalam_verifikasi: 0,
            nonaktif: 0,
            blacklist: 0,
            persen: { terverifikasi: null, dalam_verifikasi: null, nonaktif: null, blacklist: null },
        },
        insight: ['Belum ada penyedia pada filter ini.'],
        donut_klasifikasi: [],
        donut_status: [],
        tren_daftar: BULAN.map((bulan) => ({ bulan, jumlah: 0 })),
        tren_puncak: null,
        top_kontrak: [],
        kinerja: { tampil: false, top: [], donut: [] },
        peta: { tanpa_koordinat: 0, titik: [] },
        provinsi: [],
        kbli: { rows: [], total: 0, page: 1, limit: 8 },
        terbaru: [],
        aktivitas: [],
        transaksi: [],
        opsi,
    };
}
