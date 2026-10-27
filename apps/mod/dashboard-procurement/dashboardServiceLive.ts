/**
 * Agregasi live dashboard-procurement dari tabel domain.
 */

import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import {
    bumpBulan,
    deepLinkForTipeDokumen,
    emptyBulanSeries,
    hariRelatif,
    insightTender,
    isPerluTindakan,
    kelompokProsesPaket,
    labelTipeDokumen,
    num,
    parseTenderFilter,
    resolveTenggat,
    sudahPublish,
    TENDER_SORT,
    toIsoDay,
    type TenderFilter,
} from './helpers.js';
import type {
    PendingApprovalDash,
    TenderListRow,
    TenderOptions,
    TenderSummary,
} from './dashboardDummy.js';

/** Nama bulan singkat untuk seri tren. */
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'] as const;

/** Bentuk ringkasan live mempertahankan kontrak dummy. */
type LiveSummary = Omit<TenderSummary, 'data_source' | 'is_dummy'> & {
    data_source: 'live';
    is_dummy: false;
};

/** Bentuk opsi live mempertahankan kontrak dummy. */
type LiveOptions = Omit<TenderOptions, 'data_source' | 'is_dummy'> & {
    data_source: 'live';
    is_dummy: false;
};

/** Konversi nilai agregat menjadi angka aman. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Konversi tanggal database menjadi ISO atau null. */
function tanggalIso(value: unknown): string | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

/** Periksa tabel opsional agar dashboard tetap memberi empty-state pada instalasi parsial. */
async function cekTabel(knex: Knex, names: readonly string[]): Promise<Record<string, boolean>> {
    const entries = await Promise.all(names.map(async (name) => [name, await knex.schema.hasTable(name)] as const));
    return Object.fromEntries(entries);
}

/** Ekspresi tahap ongoing pertama; md_tahap sengaja hanya dihubungkan lewat tahap_id. */
function tahapNamaSql(tables: Record<string, boolean>): string {
    if (!tables.paket_tahap || !tables.md_tahap) return 'NULL';
    return `(SELECT mt.tahap_nama
        FROM paket_tahap pt
        JOIN md_tahap mt ON mt.tahap_id = pt.tahap_id
        WHERE pt.tenant_id = p.tenant_id
          AND pt.paket_id = p.paket_id
          AND pt.paket_tahap_status = 'ongoing'
        ORDER BY pt.paket_tahap_urutan ASC
        LIMIT 1)`;
}

/** Subquery tanggal selesai tahap ongoing urutan terkecil. */
function tahapSelesaiSql(tables: Record<string, boolean>): string {
    if (!tables.paket_tahap) return 'NULL';
    return `(SELECT pt.paket_tahap_selesai
        FROM paket_tahap pt
        WHERE pt.tenant_id = p.tenant_id
          AND pt.paket_id = p.paket_id
          AND pt.paket_tahap_status = 'ongoing'
        ORDER BY pt.paket_tahap_urutan ASC
        LIMIT 1)`;
}

/** Cast timestamptz ke tanggal kalender UTC (selaras perlu_tindakan / helper). */
function utcDateFromTimestamptz(sqlExpr: string): string {
    return `(${sqlExpr} AT TIME ZONE 'UTC')::date`;
}

/** COALESCE tenggat tahap ongoing lalu tanggal selesai paket untuk sort SQL. */
function tenggatSortExpr(tables: Record<string, boolean>): string {
    const tahap = tahapSelesaiSql(tables);
    if (!tables.paket_detail) return utcDateFromTimestamptz(tahap);
    return `COALESCE(${utcDateFromTimestamptz(tahap)}, ${utcDateFromTimestamptz('pd.paket_tanggal_selesai')})`;
}

/** Kerangka chart lengkap dengan seri bulan nol untuk instalasi tanpa paket. */
function chartsKosong() {
    const nol = emptyBulanSeries();
    return {
        metode: { labels: [] as string[], series: [] as number[] },
        tahap: { labels: [] as string[], series: [] as number[] },
        status: { labels: [] as string[], series: [] as number[] },
        publish: { labels: ['Sudah publish', 'Belum publish'], series: [0, 0] },
        bulanan: { labels: [...BULAN], series: [...nol] },
        masuk_selesai: { labels: [...BULAN], masuk: [...nol], selesai: [...nol] },
        pagu_hps: { labels: [...BULAN], pagu: [...nol], hps: [...nol] },
        jenis: { labels: [] as string[], series: [] as number[] },
        pic: { labels: [] as string[], series: [] as number[] },
        hps_metode: { labels: [] as string[], series: [] as number[] },
    };
}

/** Terapkan filter paket dengan pilihan mengecualikan facet metode atau status. */
function filterTender(
    q: Knex.QueryBuilder,
    filter: TenderFilter,
    tables: Record<string, boolean>,
    options: { abaikanMetode?: boolean; abaikanStatus?: boolean } = {},
): Knex.QueryBuilder {
    const yearSql = tables.paket_detail
        ? 'COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM pd.paket_tanggal_mulai))'
        : 'p.tahun_anggaran';
    q.andWhereRaw(`${yearSql} = ?`, [filter.tahun]);
    if (filter.tgl_from) {
        if (tables.paket_detail) q.andWhere('pd.paket_tanggal_mulai', '>=', filter.tgl_from);
        else q.andWhereRaw('FALSE');
    }
    if (filter.tgl_to) {
        if (tables.paket_detail) q.andWhereRaw('pd.paket_tanggal_mulai < ?::date + 1', [filter.tgl_to]);
        else q.andWhereRaw('FALSE');
    }
    if (filter.organisasi_id) q.andWhere('p.organisasi_id', filter.organisasi_id);
    if (!options.abaikanMetode && filter.metode_id) q.andWhere('p.metode_id', filter.metode_id);
    if (filter.jenis_pengadaan_id) q.andWhere('p.jenis_pengadaan_id', filter.jenis_pengadaan_id);
    if (!options.abaikanStatus && filter.status) q.andWhere('p.paket_status', filter.status);
    if (filter.pic_user_id) q.andWhere('p.paket_pic_user_id', filter.pic_user_id);
    if (filter.publish === 'sudah') {
        if (tables.paket_detail) q.whereNotNull('pd.paket_tanggal_publish');
        else q.andWhereRaw('FALSE');
    }
    if (filter.publish === 'belum' && tables.paket_detail) q.whereNull('pd.paket_tanggal_publish');
    if (filter.tahap_id) {
        if (tables.paket_tahap) {
            q.whereExists(function tahapFilter() {
                this.select('*')
                    .from('paket_tahap as ptx')
                    .whereRaw('ptx.tenant_id = p.tenant_id')
                    .andWhereRaw('ptx.paket_id = p.paket_id')
                    .andWhere('ptx.paket_tahap_status', 'ongoing')
                    .andWhere('ptx.tahap_id', filter.tahap_id);
            });
        } else q.andWhereRaw('FALSE');
    }
    return q;
}

/** Bangun query dasar paket dan join tenant-scoped yang tersedia. */
function tenderQuery(
    knex: Knex,
    tenantId: string,
    filter: TenderFilter,
    tables: Record<string, boolean>,
    options: { abaikanMetode?: boolean; abaikanStatus?: boolean } = {},
): Knex.QueryBuilder {
    let q = knex('paket as p').where('p.tenant_id', tenantId);
    if (tables.paket_detail) {
        q = q.leftJoin('paket_detail as pd', function joinDetail() {
            this.on('pd.paket_id', '=', 'p.paket_id').andOn('pd.tenant_id', '=', 'p.tenant_id');
        });
    }
    if (tables.organisasi) {
        q = q.leftJoin('organisasi as o', function joinOrganisasi() {
            this.on('o.organisasi_id', '=', 'p.organisasi_id').andOn('o.tenant_id', '=', 'p.tenant_id');
        });
    }
    if (tables.md_metode) {
        q = q.leftJoin('md_metode as mm', function joinMetode() {
            this.on('mm.metode_id', '=', 'p.metode_id').andOn('mm.tenant_id', '=', 'p.tenant_id');
        });
    }
    if (tables.md_jenis_pengadaan) {
        q = q.leftJoin('md_jenis_pengadaan as mjp', function joinJenis() {
            this.on('mjp.jenis_pengadaan_id', '=', 'p.jenis_pengadaan_id').andOn('mjp.tenant_id', '=', 'p.tenant_id');
        });
    }
    if (tables.fw_users) q = q.leftJoin('fw_users as u', 'u.user_id', 'p.paket_pic_user_id');
    filterTender(q, filter, tables, options);
    if (filter.q) {
        const like = `%${filter.q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
        q.andWhere(function keyword() {
            this.where('p.paket_judul', 'ilike', like).orWhere('p.paket_kode', 'ilike', like);
            if (tables.organisasi) this.orWhere('o.organisasi_nama', 'ilike', like);
            if (tables.md_metode) this.orWhere('mm.metode_nama', 'ilike', like);
            if (tables.fw_users) this.orWhere('u.nama', 'ilike', like);
            if (tables.paket_tahap && tables.md_tahap) {
                this.orWhereExists(
                    knex('paket_tahap as ptq')
                        .join('md_tahap as mtq', 'mtq.tahap_id', 'ptq.tahap_id')
                        .select(knex.raw('1'))
                        .whereRaw('ptq.tenant_id = p.tenant_id')
                        .andWhereRaw('ptq.paket_id = p.paket_id')
                        .andWhere('ptq.paket_tahap_status', 'ongoing')
                        .andWhere('mtq.tahap_nama', 'ilike', like),
                );
            }
        });
    }
    return q;
}

/** Hitung tugas approval menunggu untuk user. */
async function countPendingForUser(knex: Knex, tenantId: string, userId: string): Promise<number> {
    if (!(await knex.schema.hasTable('approval_tugas'))) return 0;
    const row = (await knex('approval_tugas')
        .where({
            tenant_id: tenantId,
            approval_tugas_user_id: userId,
            approval_tugas_status: 'menunggu',
        })
        .count('* as c')
        .first()) as Record<string, unknown> | undefined;
    return num(row);
}

/** Ringkasan KPI, facet, chart, dan insight tender live. */
export async function getTenderSummaryLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
): Promise<LiveSummary> {
    const filter = parseTenderFilter(params, userId, new Date().getFullYear());
    const tables = await cekTabel(knex, [
        'paket', 'paket_detail', 'paket_tahap', 'md_tahap', 'md_metode',
        'md_jenis_pengadaan', 'organisasi', 'fw_users',
    ]);
    if (!tables.paket) {
        const kosong = { sudah_publish: 0, belum_publish: 0, gagal: 0, berjalan: 0 };
        return {
            filter, tahun: filter.tahun, kartu_metode: [{ metode_id: '', nama: 'Semua', jumlah: 0 }],
            proses: kosong,
            highlight: { metode_teratas: null, persen_metode: null, tahap_teratas: null, gagal: 0, belum_publish: 0, total_pagu: 0, total_hps: 0 },
            charts: chartsKosong(),
            insight: insightTender({ metodeTeratas: null, persenMetode: null, tahapTeratas: null, gagal: 0, belumPublish: 0 }),
            data_source: 'live', is_dummy: false,
        };
    }

    const selectRows = (query: Knex.QueryBuilder) => query.select(
        'p.paket_id', 'p.paket_status', 'p.paket_pagu', 'p.paket_hps', 'p.metode_id', 'p.created_at', 'p.paket_pic_user_id',
        knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, 'Tanpa metode') AS metode_nama` : `'Tanpa metode' AS metode_nama`),
        knex.raw(tables.md_jenis_pengadaan
            ? `COALESCE(mjp.jenis_pengadaan_nama, 'Tanpa jenis') AS jenis_nama`
            : `'Tanpa jenis' AS jenis_nama`),
        knex.raw(tables.fw_users ? `COALESCE(u.nama, 'Tanpa PIC') AS pic_nama` : `'Tanpa PIC' AS pic_nama`),
        knex.raw(tables.paket_detail ? 'pd.paket_tanggal_mulai' : 'NULL AS paket_tanggal_mulai'),
        knex.raw(tables.paket_detail ? 'pd.paket_tanggal_selesai' : 'NULL AS paket_tanggal_selesai'),
        knex.raw(tables.paket_detail ? 'pd.paket_tanggal_publish' : 'NULL AS paket_tanggal_publish'),
        knex.raw(`${tahapNamaSql(tables)} AS tahap_nama`),
    ) as Promise<Record<string, unknown>[]>;
    const rows = await selectRows(tenderQuery(knex, tenantId, filter, tables));
    const metodeRows = await selectRows(tenderQuery(knex, tenantId, filter, tables, { abaikanMetode: true }));
    const prosesRows = await selectRows(tenderQuery(knex, tenantId, filter, tables, { abaikanStatus: true }));

    const metodeCount = new Map<string, { nama: string; jumlah: number }>();
    for (const row of metodeRows) {
        const id = String(row.metode_id ?? '');
        const item = metodeCount.get(id) ?? { nama: String(row.metode_nama ?? 'Tanpa metode'), jumlah: 0 };
        item.jumlah += 1;
        metodeCount.set(id, item);
    }
    const masterMetode = tables.md_metode
        ? ((await knex('md_metode').where({ tenant_id: tenantId }).orderBy('metode_nama').select('metode_id', 'metode_nama')) as Record<string, unknown>[])
        : [];
    const kartuMetode = [
        { metode_id: '', nama: 'Semua', jumlah: metodeRows.length },
        ...masterMetode.map((row) => ({
            metode_id: String(row.metode_id ?? ''),
            nama: String(row.metode_nama ?? ''),
            jumlah: metodeCount.get(String(row.metode_id ?? ''))?.jumlah ?? 0,
        })),
    ];
    for (const [id, value] of metodeCount) {
        if (!kartuMetode.some((item) => item.metode_id === id)) kartuMetode.push({ metode_id: id, ...value });
    }

    const proses = { sudah_publish: 0, belum_publish: 0, gagal: 0, berjalan: 0 };
    for (const row of prosesRows) {
        if (sudahPublish(row.paket_tanggal_publish)) proses.sudah_publish += 1;
        else proses.belum_publish += 1;
        const kelompok = kelompokProsesPaket(String(row.paket_status ?? ''));
        if (kelompok === 'gagal') proses.gagal += 1;
        if (kelompok === 'berjalan') proses.berjalan += 1;
    }

    const statusMap = new Map<string, number>();
    const tahapMap = new Map<string, number>();
    const jenisMap = new Map<string, number>();
    const picMap = new Map<string, number>();
    const hpsMetodeMap = new Map<string, number>();
    const bulanan = emptyBulanSeries();
    const masukBulan = emptyBulanSeries();
    const selesaiBulan = emptyBulanSeries();
    const paguBulan = emptyBulanSeries();
    const hpsBulan = emptyBulanSeries();
    const picAktif = new Set(['selesai', 'dibatalkan', 'tender_ulang']);
    let totalPagu = 0;
    let totalHps = 0;
    for (const row of rows) {
        const status = String(row.paket_status ?? 'Tanpa status');
        statusMap.set(status, (statusMap.get(status) ?? 0) + 1);
        const tahap = String(row.tahap_nama ?? '').trim();
        if (tahap) tahapMap.set(tahap, (tahapMap.get(tahap) ?? 0) + 1);
        const tanggal = row.paket_tanggal_mulai ? new Date(String(row.paket_tanggal_mulai)) : null;
        if (tanggal && !Number.isNaN(tanggal.getTime()) && tanggal.getFullYear() === filter.tahun) bulanan[tanggal.getMonth()] += 1;
        bumpBulan(masukBulan, row.created_at, filter.tahun);
        if (status === 'selesai') bumpBulan(selesaiBulan, row.paket_tanggal_selesai, filter.tahun);
        const pagu = angka(row.paket_pagu);
        const hps = angka(row.paket_hps);
        bumpBulan(paguBulan, row.created_at, filter.tahun, pagu);
        bumpBulan(hpsBulan, row.created_at, filter.tahun, hps);
        const jenisLabel = String(row.jenis_nama ?? 'Tanpa jenis');
        jenisMap.set(jenisLabel, (jenisMap.get(jenisLabel) ?? 0) + 1);
        const metodeLabel = String(row.metode_nama ?? 'Tanpa metode');
        hpsMetodeMap.set(metodeLabel, (hpsMetodeMap.get(metodeLabel) ?? 0) + hps);
        if (!picAktif.has(status)) {
            const picLabel = String(row.pic_nama ?? 'Tanpa PIC').trim() || 'Tanpa PIC';
            picMap.set(picLabel, (picMap.get(picLabel) ?? 0) + 1);
        }
        totalPagu += pagu;
        totalHps += hps;
    }
    const metodeTeratas = [...metodeCount.values()].sort((a, b) => b.jumlah - a.jumlah)[0] ?? null;
    const tahapTeratas = [...tahapMap].sort((a, b) => b[1] - a[1])[0] ?? null;
    const persenMetode = metodeTeratas && metodeRows.length
        ? Math.round((metodeTeratas.jumlah / metodeRows.length) * 1000) / 10
        : null;
    const highlight = {
        metode_teratas: metodeTeratas?.nama ?? null,
        persen_metode: persenMetode,
        tahap_teratas: tahapTeratas?.[0] ?? null,
        gagal: proses.gagal,
        belum_publish: proses.belum_publish,
        total_pagu: totalPagu,
        total_hps: totalHps,
    };
    const metodeChart = [...metodeCount.values()].sort((a, b) => b.jumlah - a.jumlah);
    const tahapChart = [...tahapMap].sort((a, b) => b[1] - a[1]);
    const statusChart = [...statusMap].sort((a, b) => b[1] - a[1]);
    const jenisChart = [...jenisMap].sort((a, b) => b[1] - a[1]);
    const picChart = [...picMap].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const hpsMetodeChart = [...hpsMetodeMap].sort((a, b) => b[1] - a[1]);
    return {
        filter,
        tahun: filter.tahun,
        kartu_metode: kartuMetode,
        proses,
        highlight,
        charts: {
            metode: { labels: metodeChart.map((item) => item.nama), series: metodeChart.map((item) => item.jumlah) },
            tahap: { labels: tahapChart.map(([label]) => label), series: tahapChart.map(([, jumlah]) => jumlah) },
            status: { labels: statusChart.map(([label]) => label), series: statusChart.map(([, jumlah]) => jumlah) },
            publish: { labels: ['Sudah publish', 'Belum publish'], series: [proses.sudah_publish, proses.belum_publish] },
            bulanan: { labels: [...BULAN], series: bulanan },
            masuk_selesai: { labels: [...BULAN], masuk: masukBulan, selesai: selesaiBulan },
            pagu_hps: { labels: [...BULAN], pagu: paguBulan, hps: hpsBulan },
            jenis: { labels: jenisChart.map(([label]) => label), series: jenisChart.map(([, jumlah]) => jumlah) },
            pic: { labels: picChart.map(([label]) => label), series: picChart.map(([, jumlah]) => jumlah) },
            hps_metode: { labels: hpsMetodeChart.map(([label]) => label), series: hpsMetodeChart.map(([, jumlah]) => jumlah) },
        },
        insight: insightTender({
            metodeTeratas: highlight.metode_teratas,
            persenMetode: highlight.persen_metode,
            tahapTeratas: highlight.tahap_teratas,
            gagal: highlight.gagal,
            belumPublish: highlight.belum_publish,
        }),
        data_source: 'live',
        is_dummy: false,
    };
}

/** Daftar monitoring tender live berhalaman. */
export async function getTenderListLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    params: Record<string, unknown>,
) {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(params.limit ?? 10) || 10, 1), 100);
    const filter = parseTenderFilter(params, userId, new Date().getFullYear());
    const tables = await cekTabel(knex, ['paket', 'paket_detail', 'paket_tahap', 'md_tahap', 'md_metode', 'organisasi', 'fw_users']);
    if (!tables.paket) return listResponse<TenderListRow>([], 0, page, limit);
    const base = tenderQuery(knex, tenantId, filter, tables);
    const totalRow = (await base.clone().countDistinct({ c: 'p.paket_id' }).first()) as Record<string, unknown> | undefined;
    const sortRaw = String(params.sort_field ?? '').trim();
    const sortWhitelisted = TENDER_SORT.includes(sortRaw as (typeof TENDER_SORT)[number]);
    const direction = String(params.sort_order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    const tenggatExpr = tenggatSortExpr(tables);
    const utcTodaySql = `(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`;
    const perluTindakanExpr = `(CASE WHEN ${tenggatExpr} IS NOT NULL AND ${tenggatExpr} <= ${utcTodaySql} THEN 1 ELSE 0 END)`;
    const listQuery = base
        .select(
            'p.paket_id', 'p.paket_kode', 'p.paket_judul', 'p.paket_pagu', 'p.paket_hps',
            'p.paket_status', 'p.paket_pic_user_id',
            knex.raw(tables.organisasi ? `COALESCE(o.organisasi_nama, '') AS organisasi_nama` : `'' AS organisasi_nama`),
            knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, '') AS metode_nama` : `'' AS metode_nama`),
            knex.raw(tables.fw_users ? `COALESCE(u.nama, '') AS pic_nama` : `'' AS pic_nama`),
            knex.raw(tables.paket_detail ? 'pd.paket_tanggal_mulai' : 'NULL AS paket_tanggal_mulai'),
            knex.raw(tables.paket_detail ? 'pd.paket_tanggal_selesai' : 'NULL AS paket_tanggal_selesai'),
            knex.raw(tables.paket_detail ? 'pd.paket_tanggal_publish' : 'NULL AS paket_tanggal_publish'),
            knex.raw(`${tahapNamaSql(tables)} AS tahap_nama`),
            knex.raw(`${tahapSelesaiSql(tables)} AS tahap_selesai`),
        )
        .offset((page - 1) * limit)
        .limit(limit);
    if (!sortWhitelisted) {
        listQuery
            .orderByRaw(`${perluTindakanExpr} DESC`)
            .orderByRaw(`${tenggatExpr} ASC NULLS LAST`);
    } else if (sortRaw === 'tenggat') {
        listQuery.orderByRaw(`${tenggatExpr} ${direction === 'asc' ? 'ASC NULLS LAST' : 'DESC NULLS LAST'}`);
    } else if (sortRaw === 'perlu_tindakan') {
        listQuery.orderByRaw(`${perluTindakanExpr} ${direction.toUpperCase()}`);
    } else {
        const sortColumn: Record<string, string | Knex.Raw> = {
            paket_tanggal_mulai: tables.paket_detail ? 'pd.paket_tanggal_mulai' : 'p.created_at',
            paket_judul: 'p.paket_judul',
            organisasi_nama: tables.organisasi ? 'o.organisasi_nama' : 'p.paket_judul',
            metode_nama: tables.md_metode ? 'mm.metode_nama' : 'p.paket_judul',
            paket_pagu: 'p.paket_pagu',
            paket_hps: 'p.paket_hps',
            tahap_nama: tables.paket_tahap && tables.md_tahap ? knex.raw(tahapNamaSql(tables)) : 'p.paket_judul',
            paket_status: 'p.paket_status',
        };
        listQuery.orderBy(sortColumn[sortRaw] ?? sortColumn.paket_tanggal_mulai!, direction);
    }
    const rows = (await listQuery) as Record<string, unknown>[];
    const today = toIsoDay(new Date()) ?? '';
    return listResponse(rows.map((row) => {
        const { tenggat, sumber } = resolveTenggat({
            tahapSelesai: row.tahap_selesai,
            paketSelesai: row.paket_tanggal_selesai,
        });
        return {
            paket_id: String(row.paket_id ?? ''),
            paket_kode: String(row.paket_kode ?? ''),
            paket_judul: String(row.paket_judul ?? ''),
            organisasi_nama: String(row.organisasi_nama ?? ''),
            metode_nama: String(row.metode_nama ?? ''),
            paket_tanggal_mulai: tanggalIso(row.paket_tanggal_mulai),
            paket_tanggal_selesai: tanggalIso(row.paket_tanggal_selesai),
            paket_pagu: angka(row.paket_pagu),
            paket_hps: angka(row.paket_hps),
            tahap_nama: String(row.tahap_nama ?? ''),
            paket_status: String(row.paket_status ?? ''),
            pic_user_id: String(row.paket_pic_user_id ?? ''),
            pic_nama: String(row.pic_nama ?? ''),
            sudah_publish: sudahPublish(row.paket_tanggal_publish),
            tenggat,
            tenggat_sumber: sumber,
            hari_relatif: hariRelatif(tenggat, today),
            perlu_tindakan: isPerluTindakan(tenggat, today),
        };
    }), angka(totalRow?.c), page, limit);
}

/** Opsi tahun dan dimensi filter tender live. */
export async function getTenderOptionsLive(
    knex: Knex,
    tenantId: string,
    _params: Record<string, unknown>,
): Promise<LiveOptions> {
    const tables = await cekTabel(knex, [
        'paket', 'paket_detail', 'paket_tahap', 'md_tahap', 'md_metode',
        'md_jenis_pengadaan', 'organisasi', 'fw_users',
    ]);
    const years = new Set<number>();
    if (tables.paket) {
        const rows = (await knex('paket as p')
            .modify((q) => {
                if (tables.paket_detail) {
                    q.leftJoin('paket_detail as pd', function joinDetail() {
                        this.on('pd.paket_id', '=', 'p.paket_id').andOn('pd.tenant_id', '=', 'p.tenant_id');
                    });
                }
            })
            .where('p.tenant_id', tenantId)
            .distinct(knex.raw(tables.paket_detail
                ? 'COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM pd.paket_tanggal_mulai))::int AS tahun'
                : 'p.tahun_anggaran::int AS tahun'))) as Record<string, unknown>[];
        rows.forEach((row) => {
            const year = angka(row.tahun);
            if (year) years.add(year);
        });
    }
    const organisasi = tables.organisasi
        ? ((await knex('organisasi').where({ tenant_id: tenantId }).orderBy('organisasi_nama').select('organisasi_id', 'organisasi_nama')) as LiveOptions['organisasi'])
        : [];
    const metode = tables.md_metode
        ? ((await knex('md_metode').where({ tenant_id: tenantId }).orderBy('metode_nama').select('metode_id', 'metode_nama')) as LiveOptions['metode'])
        : [];
    const jenis = tables.md_jenis_pengadaan
        ? ((await knex('md_jenis_pengadaan').where({ tenant_id: tenantId }).orderBy('jenis_pengadaan_nama')
            .select('jenis_pengadaan_id', 'jenis_pengadaan_nama')) as LiveOptions['jenis_pengadaan'])
        : [];
    const tahap = tables.md_tahap
        ? ((await knex('md_tahap').orderBy('tahap_nama').select('tahap_id', 'tahap_nama')) as LiveOptions['tahap'])
        : [];
    const statusRows = tables.paket
        ? ((await knex('paket').where({ tenant_id: tenantId }).whereNotNull('paket_status').distinct('paket_status').orderBy('paket_status')) as { paket_status: string }[])
        : [];
    const pic = tables.paket && tables.fw_users
        ? ((await knex('paket as p').join('fw_users as u', 'u.user_id', 'p.paket_pic_user_id')
            .where('p.tenant_id', tenantId).distinct('u.user_id', 'u.nama').orderBy('u.nama')) as LiveOptions['pic'])
        : [];
    return {
        tahun_options: [...years].sort((a, b) => b - a),
        organisasi,
        metode,
        jenis_pengadaan: jenis,
        tahap,
        status: statusRows.map((row) => row.paket_status),
        pic,
        data_source: 'live',
        is_dummy: false,
    };
}

/** Antrian pending approval untuk user login. */
export async function getPendingApprovalLive(
    knex: Knex,
    tenantId: string,
    userId: string,
    limit = 50,
): Promise<PendingApprovalDash> {
    if (!(await knex.schema.hasTable('approval_tugas')) || !(await knex.schema.hasTable('approval_instance'))) {
        return { rows: [], total: 0, data_source: 'live', is_dummy: false };
    }

    const total = await countPendingForUser(knex, tenantId, userId);
    const rowsRaw = (await knex('approval_tugas as t')
        .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
        .where({
            't.tenant_id': tenantId,
            't.approval_tugas_user_id': userId,
            't.approval_tugas_status': 'menunggu',
        })
        .orderBy('t.created_at', 'desc')
        .limit(limit)
        .select(
            't.approval_tugas_id',
            't.approval_instance_id',
            't.created_at',
            'i.approval_instance_tipe_dokumen',
            'i.approval_instance_dokumen_id',
            'i.approval_instance_status',
        )) as Record<string, unknown>[];

    const rows = rowsRaw.map((r) => {
        const tipe = String(r.approval_instance_tipe_dokumen ?? '');
        return {
            approval_tugas_id: String(r.approval_tugas_id),
            approval_instance_id: String(r.approval_instance_id),
            tipe_dokumen: tipe,
            tipe_label: labelTipeDokumen(tipe),
            dokumen_id: String(r.approval_instance_dokumen_id ?? ''),
            status_instance: String(r.approval_instance_status ?? ''),
            created_at: r.created_at ? new Date(String(r.created_at)).toISOString() : null,
            deep_link: deepLinkForTipeDokumen(tipe),
        };
    });

    return { rows, total, data_source: 'live', is_dummy: false };
}
