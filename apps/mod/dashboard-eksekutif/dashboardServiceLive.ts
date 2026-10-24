/** Agregasi live dashboard-eksekutif dari tabel domain. */

import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import type { EksekutifOptions, EksekutifSummary } from './dashboardDummy.js';
import {
    BULAN,
    CATATAN_SELISIH,
    LIST_AKTIF_SORT,
    LIST_BELUM_SORT,
    efisiensiKontrak,
    insightEksekutif,
    kelompokStatusPaket,
    nilaiPaketDanLabel,
    parseExecFilter,
    persen,
    predikatSkor,
    progressTahap,
    type ExecFilter,
} from './helpers.js';

/** Status paket yang masih berada dalam proses pengadaan. */
const STATUS_PROSES = ['published', 'berjalan', 'evaluasi'] as const;
/** Status kontrak yang menandakan paket sudah berkontrak. */
const STATUS_KONTRAK = ['pending_approval', 'active', 'suspended', 'completed', 'expired', 'closed', 'terminated'] as const;

/** Bentuk live mempertahankan field dummy tetapi mengganti metadata sumber. */
type LiveSummary = Omit<EksekutifSummary, 'data_source' | 'is_dummy'> & {
    data_source: 'live';
    is_dummy: false;
};

/** Bentuk opsi live mempertahankan field dummy tetapi mengganti metadata sumber. */
type LiveOptions = Omit<EksekutifOptions, 'data_source' | 'is_dummy'> & {
    data_source: 'live';
    is_dummy: false;
};

/** Konversi nilai agregat PostgreSQL menjadi angka aman. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Konversi tanggal database menjadi teks ISO yang stabil untuk API. */
function tanggalIso(value: unknown): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

/** Periksa ketersediaan beberapa tabel tanpa melempar saat instalasi belum lengkap. */
async function cekTabel(knex: Knex, names: readonly string[]): Promise<Record<string, boolean>> {
    const entries = await Promise.all(names.map(async (name) => [name, await knex.schema.hasTable(name)] as const));
    return Object.fromEntries(entries);
}

/** Terapkan periode created_at pada entitas biasa. */
function filterTanggal(q: Knex.QueryBuilder, column: string, filter: ExecFilter): Knex.QueryBuilder {
    if (filter.tgl_from) q.andWhere(column, '>=', filter.tgl_from);
    if (filter.tgl_to) q.andWhere(column, '<', q.client.raw('?::date + 1', [filter.tgl_to]));
    return q;
}

/** Terapkan tahun dan dimensi yang berlaku pada paket. */
function filterPaket(q: Knex.QueryBuilder, filter: ExecFilter, hasDetail: boolean): Knex.QueryBuilder {
    const yearSql = hasDetail
        ? 'COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM pd.paket_tanggal_mulai))'
        : 'p.tahun_anggaran';
    q.andWhereRaw(`${yearSql} = ?`, [filter.tahun]);
    filterTanggal(q, 'p.created_at', filter);
    if (filter.organisasi_id) q.andWhere('p.organisasi_id', filter.organisasi_id);
    if (filter.metode_id) q.andWhere('p.metode_id', filter.metode_id);
    if (filter.jenis_pengadaan_id) q.andWhere('p.jenis_pengadaan_id', filter.jenis_pengadaan_id);
    if (filter.sumber_anggaran) q.andWhere('p.sumber_anggaran', filter.sumber_anggaran);
    return q;
}

/** Bangun query paket tenant beserta detail opsional untuk aturan tahun. */
function paketQuery(knex: Knex, tenantId: string, filter: ExecFilter, hasDetail: boolean): Knex.QueryBuilder {
    const q = knex('paket as p').where('p.tenant_id', tenantId);
    if (hasDetail) {
        q.leftJoin('paket_detail as pd', function joinDetail() {
            this.on('pd.paket_id', '=', 'p.paket_id').andOn('pd.tenant_id', '=', 'p.tenant_id');
        });
    }
    return filterPaket(q, filter, hasDetail);
}

/** Terapkan tahun dan dimensi yang berlaku pada request. */
function filterRequest(q: Knex.QueryBuilder, filter: ExecFilter): Knex.QueryBuilder {
    q.andWhereRaw('EXTRACT(YEAR FROM r.created_at) = ?', [filter.tahun]);
    filterTanggal(q, 'r.created_at', filter);
    if (filter.organisasi_id) q.andWhere('r.organisasi_id', filter.organisasi_id);
    if (filter.metode_id) q.andWhere('r.metode_id', filter.metode_id);
    if (filter.jenis_pengadaan_id) q.andWhere('r.jenis_pengadaan_id', filter.jenis_pengadaan_id);
    return q;
}

/** Terapkan periode contract_mulai dan dimensi paket pada kontrak. */
function filterContract(q: Knex.QueryBuilder, filter: ExecFilter): Knex.QueryBuilder {
    q.andWhereRaw('EXTRACT(YEAR FROM COALESCE(c.contract_mulai, c.created_at)) = ?', [filter.tahun]);
    if (filter.tgl_from) q.andWhereRaw('c.contract_mulai >= ?::date', [filter.tgl_from]);
    if (filter.tgl_to) q.andWhereRaw('c.contract_mulai < ?::date + 1', [filter.tgl_to]);
    if (filter.organisasi_id) q.andWhere('p.organisasi_id', filter.organisasi_id);
    if (filter.metode_id) q.andWhere('p.metode_id', filter.metode_id);
    if (filter.jenis_pengadaan_id) q.andWhere('p.jenis_pengadaan_id', filter.jenis_pengadaan_id);
    if (filter.sumber_anggaran) q.andWhere('p.sumber_anggaran', filter.sumber_anggaran);
    return q;
}

/** Query kontrak tenant yang terhubung ke paket untuk seluruh filter dashboard. */
function contractQuery(knex: Knex, tenantId: string, filter: ExecFilter): Knex.QueryBuilder {
    return filterContract(
        knex('contract as c')
            .join('paket as p', function joinPaket() {
                this.on('p.paket_id', '=', 'c.paket_id').andOn('p.tenant_id', '=', 'c.tenant_id');
            })
            .where('c.tenant_id', tenantId),
        filter,
    );
}

/** Ambil KPI RUP tanpa mempersempit organisasi atau dimensi paket. */
async function loadRup(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['rup']> {
    if (!tables.plan || !tables.plan_item) {
        return { jumlah: 0, nilai: 0, disetujui: 0, disetujui_persen: null, ditolak: 0, ditolak_persen: null, sudah_pengadaan: 0 };
    }
    const procurementChecks: string[] = [];
    if (tables.request) {
        procurementChecks.push('EXISTS (SELECT 1 FROM request r WHERE r.tenant_id = pi.tenant_id AND r.plan_item_id = pi.plan_item_id)');
    }
    if (tables.paket) {
        procurementChecks.push('EXISTS (SELECT 1 FROM paket px WHERE px.tenant_id = pi.tenant_id AND px.plan_item_id = pi.plan_item_id)');
    }
    if (tables.paket_item_source) {
        procurementChecks.push('EXISTS (SELECT 1 FROM paket_item_source ps WHERE ps.tenant_id = pi.tenant_id AND ps.plan_item_id = pi.plan_item_id)');
    }
    const sudahSql = procurementChecks.length ? procurementChecks.join(' OR ') : 'FALSE';
    const q = knex('plan_item as pi')
        .join('plan as pl', function joinPlan() {
            this.on('pl.plan_id', '=', 'pi.plan_id').andOn('pl.tenant_id', '=', 'pi.tenant_id');
        })
        .where('pi.tenant_id', tenantId)
        .andWhere('pl.plan_tahun', filter.tahun);
    filterTanggal(q, 'pi.created_at', filter);
    const row = (await q
        .select(
            knex.raw('COUNT(*)::int AS jumlah'),
            knex.raw('COALESCE(SUM(pi.plan_item_pagu), 0)::float AS nilai'),
            knex.raw(`COUNT(*) FILTER (WHERE pi.plan_item_status IN ('disetujui','final'))::int AS disetujui`),
            knex.raw(`COUNT(*) FILTER (WHERE pi.plan_item_status = 'ditolak')::int AS ditolak`),
            knex.raw(`COUNT(*) FILTER (WHERE ${sudahSql})::int AS sudah_pengadaan`),
        )
        .first()) as Record<string, unknown> | undefined;
    const jumlah = angka(row?.jumlah);
    const disetujui = angka(row?.disetujui);
    const ditolak = angka(row?.ditolak);
    return {
        jumlah,
        nilai: angka(row?.nilai),
        disetujui,
        disetujui_persen: persen(disetujui, jumlah),
        ditolak,
        ditolak_persen: persen(ditolak, jumlah),
        sudah_pengadaan: angka(row?.sudah_pengadaan),
    };
}

/** Ambil KPI purchase request sesuai dimensi request. */
async function loadPr(knex: Knex, tenantId: string, filter: ExecFilter, hasRequest: boolean): Promise<LiveSummary['pr']> {
    if (!hasRequest) return { jumlah: 0, nilai: 0 };
    const q = filterRequest(knex('request as r').where('r.tenant_id', tenantId), filter);
    const row = (await q
        .select(knex.raw('COUNT(*)::int AS jumlah'), knex.raw('COALESCE(SUM(r.request_hps), 0)::float AS nilai'))
        .first()) as Record<string, unknown> | undefined;
    return { jumlah: angka(row?.jumlah), nilai: angka(row?.nilai) };
}

/** Ambil paket terfilter sebagai dasar beberapa agregat kecil. */
async function loadPaketRows(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<Record<string, unknown>[]> {
    if (!tables.paket) return [];
    let q = paketQuery(knex, tenantId, filter, tables.paket_detail);
    if (tables.md_metode) {
        q = q.leftJoin('md_metode as mm', function joinMetode() {
            this.on('mm.metode_id', '=', 'p.metode_id').andOn('mm.tenant_id', '=', 'p.tenant_id');
        });
    }
    q = q.select(
            'p.paket_id',
            'p.paket_status',
            'p.paket_pagu',
            'p.paket_hps',
            'p.metode_id',
            knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, 'Tanpa metode') AS metode_nama` : `'Tanpa metode' AS metode_nama`),
        );
    return (await q) as Record<string, unknown>[];
}

/** Hitung paket, status, metode, dan nilai kartu dari baris terfilter. */
function summarizePaket(rows: Record<string, unknown>[]): {
    paket: Omit<LiveSummary['paket'], 'berkontrak' | 'belum_kontrak'>;
    status: LiveSummary['status_paket'];
    metode: LiveSummary['metode'];
} {
    let pagu: number | null = null;
    let hps = 0;
    let dalamProses = 0;
    const statusMap = new Map<string, number>();
    const metodeMap = new Map<string, { label: string; jumlah: number }>();
    for (const row of rows) {
        if (row.paket_pagu !== null && row.paket_pagu !== undefined) pagu = (pagu ?? 0) + angka(row.paket_pagu);
        hps += angka(row.paket_hps);
        if (STATUS_PROSES.includes(String(row.paket_status) as (typeof STATUS_PROSES)[number])) dalamProses += 1;
        const kelompok = kelompokStatusPaket(String(row.paket_status ?? ''));
        statusMap.set(kelompok, (statusMap.get(kelompok) ?? 0) + 1);
        const metodeId = String(row.metode_id ?? '');
        const current = metodeMap.get(metodeId) ?? { label: String(row.metode_nama ?? 'Tanpa metode'), jumlah: 0 };
        current.jumlah += 1;
        metodeMap.set(metodeId, current);
    }
    const nilai = nilaiPaketDanLabel(pagu, hps);
    const labels: Record<string, string> = { berjalan: 'Berjalan', selesai: 'Selesai', awal: 'Awal', lain: 'Lainnya' };
    return {
        paket: { jumlah: rows.length, nilai: nilai.nilai, nilai_label: nilai.label, dalam_proses: dalamProses },
        status: [...statusMap].map(([kelompok, jumlah]) => ({ kelompok, label: labels[kelompok] ?? kelompok, jumlah })),
        metode: [...metodeMap].map(([metode_id, value]) => ({ metode_id, label: value.label, jumlah: value.jumlah }))
            .sort((a, b) => b.jumlah - a.jumlah),
    };
}

/** Hitung paket berkontrak dan penetapan yang belum memiliki kontrak final. */
async function loadContractFlags(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<{ berkontrak: number; belum: number }> {
    if (!tables.paket) return { berkontrak: 0, belum: 0 };
    let berkontrak = 0;
    if (tables.contract) {
        const row = (await paketQuery(knex, tenantId, filter, tables.paket_detail)
            .whereExists(
                knex('contract as cx')
                    .select(knex.raw('1'))
                    .whereRaw('cx.paket_id = p.paket_id')
                    .andWhereRaw('cx.tenant_id = p.tenant_id')
                    .whereNotIn('cx.contract_status', ['cancelled', 'draft']),
            )
            .countDistinct({ c: 'p.paket_id' })
            .first()) as Record<string, unknown> | undefined;
        berkontrak = angka(row?.c);
    }
    let belum = 0;
    if (tables.penetapan && tables.contract) {
        const q = paketQuery(knex, tenantId, filter, tables.paket_detail)
            .join('penetapan as pe', function joinPenetapan() {
                this.on('pe.paket_id', '=', 'p.paket_id').andOn('pe.tenant_id', '=', 'p.tenant_id');
            })
            .where('pe.penetapan_status', 'ditetapkan')
            .whereNotExists(
                knex('contract as cx')
                    .select(knex.raw('1'))
                    .whereRaw('cx.paket_id = p.paket_id')
                    .andWhereRaw('cx.tenant_id = p.tenant_id')
                    .whereIn('cx.contract_status', [...STATUS_KONTRAK]),
            );
        const row = (await q.countDistinct({ c: 'p.paket_id' }).first()) as Record<string, unknown> | undefined;
        belum = angka(row?.c);
    }
    return { berkontrak, belum };
}

/** Hitung pasangan HPS–nilai kontrak serta status pekerjaan kontrak. */
async function loadKontrak(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['kontrak']> {
    if (!tables.contract || !tables.paket) {
        return { hps: 0, nilai: 0, selisih: 0, persen: null, pekerjaan_aktif: 0, selesai: 0, selesai_persen: null };
    }
    const perPaket = contractQuery(knex, tenantId, filter)
        .whereNotIn('c.contract_status', ['cancelled', 'draft'])
        .groupBy('p.paket_id', 'p.paket_hps')
        .select('p.paket_id', 'p.paket_hps')
        .sum({ nilai: knex.raw('COALESCE(c.current_value, c.contract_nilai, 0)') });
    const pair = (await knex.from(perPaket.as('x'))
        .select(knex.raw('COALESCE(SUM(x.paket_hps), 0)::float AS hps'), knex.raw('COALESCE(SUM(x.nilai), 0)::float AS nilai'))
        .first()) as Record<string, unknown> | undefined;
    const status = (await contractQuery(knex, tenantId, filter)
        .select(
            knex.raw(`COUNT(*) FILTER (WHERE c.contract_status = 'active')::int AS aktif`),
            knex.raw(`COUNT(*) FILTER (WHERE c.contract_status IN ('completed','closed','expired'))::int AS selesai`),
            knex.raw('COUNT(*)::int AS total'),
        )
        .first()) as Record<string, unknown> | undefined;
    const hps = angka(pair?.hps);
    const nilai = angka(pair?.nilai);
    const efisiensi = efisiensiKontrak(hps, nilai);
    return {
        hps,
        nilai,
        selisih: efisiensi.selisih,
        persen: efisiensi.persen,
        pekerjaan_aktif: angka(status?.aktif),
        selesai: angka(status?.selesai),
        selesai_persen: persen(angka(status?.selesai), angka(status?.total)),
    };
}

/** Ambil top jenis pengadaan menurut nilai kontrak. */
async function loadTopJenis(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
    totalNilai: number,
): Promise<LiveSummary['top_jenis']> {
    if (!tables.contract || !tables.paket || !tables.md_jenis_pengadaan) return [];
    const rows = (await contractQuery(knex, tenantId, filter)
        .join('md_jenis_pengadaan as mj', function joinJenis() {
            this.on('mj.jenis_pengadaan_id', '=', 'p.jenis_pengadaan_id').andOn('mj.tenant_id', '=', 'p.tenant_id');
        })
        .whereNotIn('c.contract_status', ['cancelled', 'draft'])
        .groupBy('mj.jenis_pengadaan_id', 'mj.jenis_pengadaan_nama')
        .select('mj.jenis_pengadaan_id', 'mj.jenis_pengadaan_nama')
        .countDistinct({ jumlah_paket: 'p.paket_id' })
        .sum({ nilai: knex.raw('COALESCE(c.current_value, c.contract_nilai, 0)') })
        .orderBy('nilai', 'desc')
        .limit(5)) as Record<string, unknown>[];
    return rows.map((row) => ({
        jenis_pengadaan_id: String(row.jenis_pengadaan_id ?? ''),
        label: String(row.jenis_pengadaan_nama ?? ''),
        jumlah_paket: angka(row.jumlah_paket),
        nilai: angka(row.nilai),
        kontribusi_persen: persen(angka(row.nilai), totalNilai),
    }));
}

/** Hitung ringkasan tahap untuk paket aktif. */
async function loadAktif(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['aktif']> {
    if (!tables.paket) return { jumlah: 0, tahap_7_hari: 0, progress_rata: null, nilai_hps: 0 };
    const aktifRows = (await paketQuery(knex, tenantId, filter, tables.paket_detail)
        .whereIn('p.paket_status', [...STATUS_PROSES])
        .select('p.paket_id', 'p.paket_hps')) as Record<string, unknown>[];
    if (!tables.paket_tahap || aktifRows.length === 0) {
        return { jumlah: aktifRows.length, tahap_7_hari: 0, progress_rata: null, nilai_hps: aktifRows.reduce((n, r) => n + angka(r.paket_hps), 0) };
    }
    const ids = aktifRows.map((row) => String(row.paket_id));
    const tahapRows = (await knex('paket_tahap')
        .where({ tenant_id: tenantId })
        .whereIn('paket_id', ids)
        .groupBy('paket_id')
        .select('paket_id')
        .count({ total: '*' })
        .select(knex.raw(`COUNT(*) FILTER (WHERE paket_tahap_status = 'closed')::int AS closed`))) as Record<string, unknown>[];
    const progressValues = tahapRows
        .map((row) => progressTahap(angka(row.closed), angka(row.total)))
        .filter((value): value is number => value !== null);
    const due = (await knex('paket_tahap')
        .where({ tenant_id: tenantId, paket_tahap_status: 'ongoing' })
        .whereIn('paket_id', ids)
        .whereRaw('paket_tahap_selesai BETWEEN CURRENT_DATE AND CURRENT_DATE + 7')
        .count({ c: '*' })
        .first()) as Record<string, unknown> | undefined;
    return {
        jumlah: aktifRows.length,
        tahap_7_hari: angka(due?.c),
        progress_rata: progressValues.length ? Math.round((progressValues.reduce((a, b) => a + b, 0) / progressValues.length) * 10) / 10 : null,
        nilai_hps: aktifRows.reduce((n, row) => n + angka(row.paket_hps), 0),
    };
}

/** Ambil lima kontrak terbaru pada filter. */
async function loadKontrakBaru(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['kontrak_baru']> {
    if (!tables.contract || !tables.paket) return [];
    const rows = (await contractQuery(knex, tenantId, filter)
        .orderBy('c.created_at', 'desc')
        .limit(5)
        .select(
            'c.contract_id',
            'c.contract_nomor',
            'p.paket_judul',
            'c.created_at',
            knex.raw('COALESCE(c.current_value, c.contract_nilai, 0)::float AS nilai'),
        )) as Record<string, unknown>[];
    return rows.map((row) => ({
        contract_id: String(row.contract_id ?? ''),
        contract_kode: String(row.contract_nomor ?? ''),
        paket_judul: String(row.paket_judul ?? ''),
        nilai: angka(row.nilai),
        created_at: tanggalIso(row.created_at),
    }));
}

/** Susun tren dua belas bulan dari agregat RUP, PR, dan kontrak. */
async function loadTren(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['tren']> {
    const result = Array.from({ length: 12 }, (_, index) => ({
        bulan: index + 1,
        label: BULAN[index + 1] ?? String(index + 1),
        rup_baru: 0,
        pr_baru: 0,
        kontrak_baru: 0,
        nilai_kontrak: 0,
    }));
    if (tables.plan && tables.plan_item) {
        const rows = (await knex('plan_item as pi')
            .join('plan as pl', function joinPlan() {
                this.on('pl.plan_id', '=', 'pi.plan_id').andOn('pl.tenant_id', '=', 'pi.tenant_id');
            })
            .where('pi.tenant_id', tenantId)
            .andWhere('pl.plan_tahun', filter.tahun)
            .groupByRaw('EXTRACT(MONTH FROM pi.created_at)')
            .select(knex.raw('EXTRACT(MONTH FROM pi.created_at)::int AS bulan'))
            .count({ c: '*' })) as Record<string, unknown>[];
        for (const row of rows) if (result[angka(row.bulan) - 1]) result[angka(row.bulan) - 1]!.rup_baru = angka(row.c);
    }
    if (tables.request) {
        const rows = (await filterRequest(knex('request as r').where('r.tenant_id', tenantId), { ...filter, tgl_from: null, tgl_to: null })
            .groupByRaw('EXTRACT(MONTH FROM r.created_at)')
            .select(knex.raw('EXTRACT(MONTH FROM r.created_at)::int AS bulan'))
            .count({ c: '*' })) as Record<string, unknown>[];
        for (const row of rows) if (result[angka(row.bulan) - 1]) result[angka(row.bulan) - 1]!.pr_baru = angka(row.c);
    }
    if (tables.contract && tables.paket) {
        const rows = (await contractQuery(knex, tenantId, { ...filter, tgl_from: null, tgl_to: null })
            .groupByRaw('EXTRACT(MONTH FROM COALESCE(c.contract_mulai, c.created_at))')
            .select(knex.raw('EXTRACT(MONTH FROM COALESCE(c.contract_mulai, c.created_at))::int AS bulan'))
            .count({ c: '*' })
            .sum({ nilai: knex.raw('COALESCE(c.current_value, c.contract_nilai, 0)') })) as Record<string, unknown>[];
        for (const row of rows) {
            const item = result[angka(row.bulan) - 1];
            if (item) {
                item.kontrak_baru = angka(row.c);
                item.nilai_kontrak = angka(row.nilai);
            }
        }
    }
    return result;
}

/** Ambil kinerja paket per organisasi tanpa menggandakan nilai karena join anak. */
async function loadUnit(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['unit']> {
    if (!tables.paket || !tables.organisasi) return [];
    const hasContract = tables.contract;
    const hasPenetapan = tables.penetapan;
    const rows = (await paketQuery(knex, tenantId, filter, tables.paket_detail)
        .join('organisasi as o', function joinOrganisasi() {
            this.on('o.organisasi_id', '=', 'p.organisasi_id').andOn('o.tenant_id', '=', 'p.tenant_id');
        })
        .groupBy('o.organisasi_id', 'o.organisasi_nama')
        .select('o.organisasi_id', 'o.organisasi_nama')
        .count({ jumlah_paket: '*' })
        .sum({ pagu: 'p.paket_pagu' })
        .select(knex.raw(
            hasContract
                ? `COALESCE(SUM((SELECT SUM(COALESCE(cx.current_value, cx.contract_nilai, 0)) FROM contract cx WHERE cx.tenant_id = p.tenant_id AND cx.paket_id = p.paket_id)), 0)::float AS nilai_kontrak`
                : '0::float AS nilai_kontrak',
        ))
        .select(knex.raw(
            hasPenetapan
                ? `COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM penetapan pe WHERE pe.tenant_id = p.tenant_id AND pe.paket_id = p.paket_id AND pe.penetapan_status = 'ditetapkan'))::int AS penetapan_ditetapkan`
                : '0::int AS penetapan_ditetapkan',
        ))
        .orderBy('jumlah_paket', 'desc')) as Record<string, unknown>[];
    return rows.map((row) => ({
        organisasi_id: String(row.organisasi_id ?? ''),
        organisasi_nama: String(row.organisasi_nama ?? ''),
        jumlah_paket: angka(row.jumlah_paket),
        pagu: angka(row.pagu),
        nilai_kontrak: angka(row.nilai_kontrak),
        penetapan_ditetapkan: angka(row.penetapan_ditetapkan),
    }));
}

/** Query dasar penetapan yang belum memiliki kontrak final. */
function belumQuery(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Knex.QueryBuilder {
    const q = paketQuery(knex, tenantId, filter, tables.paket_detail)
        .join('penetapan as pe', function joinPenetapan() {
            this.on('pe.paket_id', '=', 'p.paket_id').andOn('pe.tenant_id', '=', 'p.tenant_id');
        })
        .where('pe.penetapan_status', 'ditetapkan')
        .whereNotExists(
            knex('contract as cx')
                .select(knex.raw('1'))
                .whereRaw('cx.paket_id = p.paket_id')
                .andWhereRaw('cx.tenant_id = p.tenant_id')
                .whereIn('cx.contract_status', [...STATUS_KONTRAK]),
        );
    return q;
}

/** Agregasi penetapan belum berkontrak per unit dan metode. */
async function loadBelumAgg(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<{ unit: LiveSummary['belum_unit']; metode: LiveSummary['belum_metode'] }> {
    if (!tables.paket || !tables.penetapan || !tables.contract) return { unit: [], metode: [] };
    const unit = tables.organisasi
        ? ((await belumQuery(knex, tenantId, filter, tables)
            .join('organisasi as o', function joinOrganisasi() {
                this.on('o.organisasi_id', '=', 'p.organisasi_id').andOn('o.tenant_id', '=', 'p.tenant_id');
            })
            .groupBy('o.organisasi_id', 'o.organisasi_nama')
            .select(knex.raw('o.organisasi_nama AS label'))
            .count({ jumlah: '*' })
            .orderBy('jumlah', 'desc')) as Record<string, unknown>[])
        : [];
    const metode = tables.md_metode
        ? ((await belumQuery(knex, tenantId, filter, tables)
            .join('md_metode as mm', function joinMetode() {
                this.on('mm.metode_id', '=', 'p.metode_id').andOn('mm.tenant_id', '=', 'p.tenant_id');
            })
            .groupBy('mm.metode_id', 'mm.metode_nama')
            .select(knex.raw('mm.metode_nama AS label'))
            .count({ jumlah: '*' })
            .orderBy('jumlah', 'desc')) as Record<string, unknown>[])
        : [];
    return {
        unit: unit.map((row) => ({ label: String(row.label ?? ''), jumlah: angka(row.jumlah) })),
        metode: metode.map((row) => ({ label: String(row.label ?? ''), jumlah: angka(row.jumlah) })),
    };
}

/** Ambil penyedia terbesar menurut nilai kontrak. */
async function loadTopVendor(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['top_vendor_nilai']> {
    if (!tables.contract || !tables.paket || !tables.vendor) return [];
    const rows = (await contractQuery(knex, tenantId, filter)
        .join('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'c.vendor_id').andOn('v.tenant_id', '=', 'c.tenant_id');
        })
        .whereNotIn('c.contract_status', ['cancelled', 'draft'])
        .groupBy('v.vendor_id', 'v.vendor_nama')
        .select('v.vendor_id', 'v.vendor_nama')
        .sum({ nilai: knex.raw('COALESCE(c.current_value, c.contract_nilai, 0)') })
        .count({ jumlah_kontrak: '*' })
        .orderBy('nilai', 'desc')
        .limit(5)) as Record<string, unknown>[];
    return rows.map((row) => ({
        vendor_id: String(row.vendor_id ?? ''),
        vendor_nama: String(row.vendor_nama ?? ''),
        nilai: angka(row.nilai),
        jumlah_kontrak: angka(row.jumlah_kontrak),
    }));
}

/** Ambil sepuluh penyedia dengan rata-rata review final tertinggi. */
async function loadTopKinerja(
    knex: Knex,
    tenantId: string,
    tables: Record<string, boolean>,
): Promise<LiveSummary['top_kinerja']> {
    if (!tables.vendor_performance_review || !tables.vendor) return [];
    const rows = (await knex('vendor_performance_review as vr')
        .join('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'vr.vendor_id').andOn('v.tenant_id', '=', 'vr.tenant_id');
        })
        .where({ 'vr.tenant_id': tenantId, 'vr.review_status': 'finalized' })
        .whereNotNull('vr.total_score')
        .groupBy('v.vendor_id', 'v.vendor_nama')
        .select('v.vendor_id', 'v.vendor_nama')
        .avg({ skor: 'vr.total_score' })
        .orderBy('skor', 'desc')
        .limit(10)) as Record<string, unknown>[];
    return rows.map((row) => {
        const skor = Math.round(angka(row.skor) * 10) / 10;
        return { vendor_id: String(row.vendor_id ?? ''), vendor_nama: String(row.vendor_nama ?? ''), skor, predikat: predikatSkor(skor) };
    });
}

/** Hitung agenda tahap berdasarkan tanggal mulai dan tanggal selesai. */
async function loadAgenda(
    knex: Knex,
    tenantId: string,
    filter: ExecFilter,
    tables: Record<string, boolean>,
): Promise<LiveSummary['agenda']> {
    const empty = { hari_ini: 0, tujuh_hari: 0, mendatang: 0, selesai_bulan_ini: 0, minggu_ini: [] };
    if (!tables.paket_tahap || !tables.paket) return empty;
    const q = paketQuery(knex, tenantId, filter, tables.paket_detail)
        .join('paket_tahap as pt', function joinTahap() {
            this.on('pt.paket_id', '=', 'p.paket_id').andOn('pt.tenant_id', '=', 'p.tenant_id');
        });
    const monthSql = filter.tahun === new Date().getFullYear()
        ? `EXTRACT(YEAR FROM pt.paket_tahap_selesai) = ? AND EXTRACT(MONTH FROM pt.paket_tahap_selesai) = EXTRACT(MONTH FROM CURRENT_DATE)`
        : `EXTRACT(YEAR FROM pt.paket_tahap_selesai) = ?`;
    const counts = (await q.clone()
        .select(
            knex.raw(`COUNT(*) FILTER (WHERE pt.paket_tahap_mulai::date = CURRENT_DATE)::int AS hari_ini`),
            knex.raw(`COUNT(*) FILTER (WHERE pt.paket_tahap_mulai::date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7)::int AS tujuh_hari`),
            knex.raw(`COUNT(*) FILTER (WHERE pt.paket_tahap_mulai::date > CURRENT_DATE + 7)::int AS mendatang`),
            knex.raw(`COUNT(*) FILTER (WHERE pt.paket_tahap_status = 'closed' AND ${monthSql})::int AS selesai_bulan_ini`, [filter.tahun]),
        )
        .first()) as Record<string, unknown> | undefined;
    let listQ = q.clone()
        .whereNotNull('pt.paket_tahap_mulai')
        .whereRaw('pt.paket_tahap_mulai::date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7')
        .orderBy('pt.paket_tahap_mulai', 'asc')
        .limit(20);
    if (tables.md_tahap) {
        listQ = listQ.leftJoin('md_tahap as mt', function joinMasterTahap() {
            this.on('mt.tahap_id', '=', 'pt.tahap_id');
        });
    }
    if (tables.organisasi) {
        listQ = listQ.leftJoin('organisasi as o', function joinOrganisasi() {
            this.on('o.organisasi_id', '=', 'p.organisasi_id').andOn('o.tenant_id', '=', 'p.tenant_id');
        });
    }
    if (tables.fw_users) listQ = listQ.leftJoin('fw_users as u', 'u.user_id', 'p.paket_pic_user_id');
    const rows = (await listQ.select(
        'p.paket_id',
        'p.paket_judul',
        'pt.paket_tahap_mulai',
        knex.raw(tables.md_tahap ? `COALESCE(mt.tahap_nama, '') AS tahap_nama` : `'' AS tahap_nama`),
        knex.raw(tables.organisasi ? `COALESCE(o.organisasi_nama, '') AS organisasi_nama` : `'' AS organisasi_nama`),
        knex.raw(tables.fw_users ? `COALESCE(u.nama, '') AS pic_nama` : `'' AS pic_nama`),
    )) as Record<string, unknown>[];
    return {
        hari_ini: angka(counts?.hari_ini),
        tujuh_hari: angka(counts?.tujuh_hari),
        mendatang: angka(counts?.mendatang),
        selesai_bulan_ini: angka(counts?.selesai_bulan_ini),
        minggu_ini: rows.map((row) => ({
            paket_id: String(row.paket_id ?? ''),
            paket_judul: String(row.paket_judul ?? ''),
            tahap_nama: String(row.tahap_nama ?? ''),
            organisasi_nama: String(row.organisasi_nama ?? ''),
            pic_nama: String(row.pic_nama ?? ''),
            paket_tahap_mulai: tanggalIso(row.paket_tahap_mulai),
        })),
    };
}

/** Ringkasan KPI dan chart live. */
export async function getEksekutifLive(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
): Promise<LiveSummary> {
    const filter = parseExecFilter(params, new Date().getFullYear());
    const tables = await cekTabel(knex, [
        'plan', 'plan_item', 'request', 'paket', 'paket_detail', 'paket_tahap',
        'paket_item_source', 'contract', 'penetapan', 'vendor', 'vendor_performance_review',
        'md_metode', 'md_jenis_pengadaan', 'md_tahap', 'organisasi', 'fw_users',
    ]);
    const rup = await loadRup(knex, tenantId, filter, tables);
    const pr = await loadPr(knex, tenantId, filter, tables.request);
    const paketRows = await loadPaketRows(knex, tenantId, filter, tables);
    /** Distribusi metode sengaja mengabaikan filter metode tanpa memengaruhi KPI lain. */
    const metodeRows = await loadPaketRows(knex, tenantId, { ...filter, metode_id: null }, tables);
    const paketSummary = summarizePaket(paketRows);
    const metodeSummary = summarizePaket(metodeRows).metode;
    const contractFlags = await loadContractFlags(knex, tenantId, filter, tables);
    const kontrak = await loadKontrak(knex, tenantId, filter, tables);
    const topJenis = await loadTopJenis(knex, tenantId, filter, tables, kontrak.nilai);
    const aktif = await loadAktif(knex, tenantId, filter, tables);
    const kontrakBaru = await loadKontrakBaru(knex, tenantId, filter, tables);
    const tren = await loadTren(knex, tenantId, filter, tables);
    const unit = await loadUnit(knex, tenantId, filter, tables);
    const belum = await loadBelumAgg(knex, tenantId, filter, tables);
    const topVendor = await loadTopVendor(knex, tenantId, filter, tables);
    const topKinerja = await loadTopKinerja(knex, tenantId, tables);
    const agenda = await loadAgenda(knex, tenantId, filter, tables);
    const metodeTeratas = metodeSummary[0] ?? null;
    return {
        filter,
        rup,
        pr,
        paket: { ...paketSummary.paket, berkontrak: contractFlags.berkontrak, belum_kontrak: contractFlags.belum },
        kontrak,
        top_jenis: topJenis,
        status_paket: paketSummary.status,
        metode: metodeSummary,
        aktif,
        kontrak_baru: kontrakBaru,
        tren,
        unit,
        belum_unit: belum.unit,
        belum_metode: belum.metode,
        top_vendor_nilai: topVendor,
        top_kinerja: topKinerja,
        kinerja_sembunyi: topKinerja.length === 0,
        agenda,
        insight: insightEksekutif({
            metodeTeratas: metodeTeratas?.label ?? null,
            persenMetode: metodeTeratas ? persen(metodeTeratas.jumlah, metodeRows.length) : null,
            dalamProses: paketSummary.paket.dalam_proses,
            belumKontrak: contractFlags.belum,
            organisasiBelum: belum.unit[0]?.label ?? null,
        }),
        catatan_selisih: CATATAN_SELISIH,
        data_source: 'live',
        is_dummy: false,
    };
}

/** Opsi filter distinct dari master dan transaksi tenant. */
export async function getOptionsLive(
    knex: Knex,
    tenantId: string,
    _params: Record<string, unknown>,
): Promise<LiveOptions> {
    const tables = await cekTabel(knex, ['plan', 'paket', 'contract', 'organisasi', 'md_metode', 'md_jenis_pengadaan']);
    const years = new Set<number>();
    if (tables.plan) {
        const rows = (await knex('plan').where({ tenant_id: tenantId }).distinct('plan_tahun')) as Record<string, unknown>[];
        rows.forEach((row) => years.add(angka(row.plan_tahun)));
    }
    if (tables.paket) {
        const rows = (await knex('paket').where({ tenant_id: tenantId }).whereNotNull('tahun_anggaran').distinct('tahun_anggaran')) as Record<string, unknown>[];
        rows.forEach((row) => years.add(angka(row.tahun_anggaran)));
    }
    if (tables.contract) {
        const rows = (await knex('contract').where({ tenant_id: tenantId }).whereNotNull('contract_mulai')
            .distinct(knex.raw('EXTRACT(YEAR FROM contract_mulai)::int AS tahun'))) as Record<string, unknown>[];
        rows.forEach((row) => years.add(angka(row.tahun)));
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
    const sumber = tables.paket
        ? ((await knex('paket').where({ tenant_id: tenantId }).whereNotNull('sumber_anggaran')
            .whereRaw(`btrim(sumber_anggaran) <> ''`).distinct('sumber_anggaran').orderBy('sumber_anggaran')) as { sumber_anggaran: string }[])
        : [];
    return {
        tahun: [...years].filter(Boolean).sort((a, b) => b - a),
        organisasi,
        metode,
        jenis_pengadaan: jenis,
        sumber_anggaran: sumber.map((row) => row.sumber_anggaran),
        data_source: 'live',
        is_dummy: false,
    };
}

/** Daftar paket dalam proses dengan tahap ongoing pertama dan progress. */
export async function getListAktifLive(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(params.limit ?? 10) || 10, 1), 100);
    const filter = parseExecFilter(params, new Date().getFullYear());
    const tables = await cekTabel(knex, ['paket', 'paket_detail', 'paket_tahap', 'md_tahap', 'md_metode', 'fw_users']);
    if (!tables.paket) return listResponse([], 0, page, limit);
    const base = paketQuery(knex, tenantId, filter, tables.paket_detail).whereIn('p.paket_status', [...STATUS_PROSES]);
    const totalRow = (await base.clone().countDistinct({ c: 'p.paket_id' }).first()) as Record<string, unknown> | undefined;
    let q = base;
    if (tables.md_metode) {
        q = q.leftJoin('md_metode as mm', function joinMetode() {
            this.on('mm.metode_id', '=', 'p.metode_id').andOn('mm.tenant_id', '=', 'p.tenant_id');
        });
    }
    if (tables.fw_users) q = q.leftJoin('fw_users as u', 'u.user_id', 'p.paket_pic_user_id');
    const tahapSql = tables.paket_tahap && tables.md_tahap
        ? `(SELECT mt.tahap_nama FROM paket_tahap pt
            JOIN md_tahap mt ON mt.tahap_id = pt.tahap_id
            WHERE pt.tenant_id = p.tenant_id AND pt.paket_id = p.paket_id AND pt.paket_tahap_status = 'ongoing'
            ORDER BY pt.paket_tahap_urutan ASC LIMIT 1)`
        : `NULL`;
    const progressSql = tables.paket_tahap
        ? `(SELECT CASE WHEN COUNT(*) = 0 THEN NULL ELSE ROUND(COUNT(*) FILTER (WHERE pt.paket_tahap_status = 'closed')::numeric / COUNT(*) * 100, 1)
            END FROM paket_tahap pt WHERE pt.tenant_id = p.tenant_id AND pt.paket_id = p.paket_id)`
        : `NULL`;
    const sortRaw = String(params.sort_field ?? '');
    const sort = LIST_AKTIF_SORT.includes(sortRaw as (typeof LIST_AKTIF_SORT)[number]) ? sortRaw : 'paket_tanggal_mulai';
    const direction = String(params.sort_order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    const sortColumn: Record<string, string> = {
        paket_judul: 'p.paket_judul',
        paket_hps: 'p.paket_hps',
        paket_status: 'p.paket_status',
        paket_tanggal_mulai: tables.paket_detail ? 'pd.paket_tanggal_mulai' : 'p.created_at',
    };
    const rows = (await q
        .select(
            'p.paket_id', 'p.paket_kode', 'p.paket_judul', 'p.paket_hps', 'p.paket_status',
            knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, '') AS metode_nama` : `'' AS metode_nama`),
            knex.raw(tables.paket_detail ? 'pd.paket_tanggal_mulai' : 'p.created_at AS paket_tanggal_mulai'),
            knex.raw(tables.fw_users ? `COALESCE(u.nama, '') AS pic_nama` : `'' AS pic_nama`),
            knex.raw(`${tahapSql} AS tahap_nama`),
            knex.raw(`${progressSql} AS progress`),
        )
        .orderBy(sortColumn[sort] ?? sortColumn.paket_tanggal_mulai!, direction)
        .offset((page - 1) * limit)
        .limit(limit)) as Record<string, unknown>[];
    return listResponse(rows.map((row) => ({
        paket_id: String(row.paket_id ?? ''),
        paket_kode: String(row.paket_kode ?? ''),
        paket_judul: String(row.paket_judul ?? ''),
        metode_nama: String(row.metode_nama ?? ''),
        paket_hps: angka(row.paket_hps),
        tahap_nama: String(row.tahap_nama ?? ''),
        paket_tanggal_mulai: tanggalIso(row.paket_tanggal_mulai),
        pic_nama: String(row.pic_nama ?? ''),
        progress: row.progress === null ? null : angka(row.progress),
        paket_status: String(row.paket_status ?? ''),
    })), angka(totalRow?.c), page, limit);
}

/** Daftar penetapan ditetapkan yang belum memiliki kontrak final. */
export async function getListBelumLive(
    knex: Knex,
    tenantId: string,
    params: Record<string, unknown>,
) {
    const page = Math.max(Number(params.page ?? 1) || 1, 1);
    const limit = Math.min(Math.max(Number(params.limit ?? 10) || 10, 1), 100);
    const filter = parseExecFilter(params, new Date().getFullYear());
    const tables = await cekTabel(knex, ['paket', 'paket_detail', 'penetapan', 'contract', 'organisasi', 'md_metode', 'vendor']);
    if (!tables.paket || !tables.penetapan || !tables.contract) return listResponse([], 0, page, limit);
    const base = belumQuery(knex, tenantId, filter, tables);
    const totalRow = (await base.clone().countDistinct({ c: 'p.paket_id' }).first()) as Record<string, unknown> | undefined;
    let q = base;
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
    if (tables.vendor) {
        q = q.leftJoin('vendor as v', function joinVendor() {
            this.on('v.vendor_id', '=', 'pe.vendor_id_pemenang').andOn('v.tenant_id', '=', 'pe.tenant_id');
        });
    }
    const sortRaw = String(params.sort_field ?? '');
    const sort = LIST_BELUM_SORT.includes(sortRaw as (typeof LIST_BELUM_SORT)[number]) ? sortRaw : 'penetapan_pada';
    const direction = String(params.sort_order ?? '').toLowerCase() === 'asc' ? 'asc' : 'desc';
    const sortColumn: Record<string, string> = { paket_judul: 'p.paket_judul', nilai: 'p.paket_hps', penetapan_pada: 'pe.created_at' };
    const rows = (await q
        .select(
            'p.paket_id', 'p.paket_judul', 'p.paket_hps', 'pe.created_at',
            knex.raw(tables.organisasi ? `COALESCE(o.organisasi_nama, '') AS organisasi_nama` : `'' AS organisasi_nama`),
            knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, '') AS metode_nama` : `'' AS metode_nama`),
            knex.raw(tables.vendor ? `COALESCE(v.vendor_nama, '') AS vendor_nama` : `'' AS vendor_nama`),
        )
        .orderBy(sortColumn[sort] ?? sortColumn.penetapan_pada!, direction)
        .offset((page - 1) * limit)
        .limit(limit)) as Record<string, unknown>[];
    return listResponse(rows.map((row) => ({
        paket_id: String(row.paket_id ?? ''),
        paket_judul: String(row.paket_judul ?? ''),
        organisasi_nama: String(row.organisasi_nama ?? ''),
        metode_nama: String(row.metode_nama ?? ''),
        vendor_nama: String(row.vendor_nama ?? ''),
        nilai: angka(row.paket_hps),
        penetapan_pada: tanggalIso(row.created_at),
    })), angka(totalRow?.c), page, limit);
}
