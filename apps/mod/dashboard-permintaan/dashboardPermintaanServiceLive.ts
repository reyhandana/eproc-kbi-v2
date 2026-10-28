/** Query live dashboard permintaan; seluruh akses data modul berada di file ini. */

import type { Knex } from 'knex';
import { listResponse } from '../_shared/fwModuleHelpers.js';
import {
    BULAN,
    REQUEST_TENANT_COLUMN,
    buildPermintaanInsight,
    kelompokStatusRequest,
    parsePermintaanFilter,
    resolveMonitoringSort,
    resolveOrganisationScope,
    type OrganisationScope,
    type PermintaanFilter,
} from './helpers.js';
import type { PermintaanOptions, PermintaanRow, PermintaanSummary } from './dashboardPermintaanDummy.js';

/** Bentuk live opsi mempertahankan kontrak dummy dengan metadata live. */
type LiveOptions = Omit<PermintaanOptions, 'data_source' | 'is_dummy'> & { data_source: 'live'; is_dummy: false };

/** Bentuk live ringkasan mempertahankan kontrak dummy dengan metadata live. */
type LiveSummary = Omit<PermintaanSummary, 'data_source' | 'is_dummy'> & { data_source: 'live'; is_dummy: false };

/** Konversi count/sum PostgreSQL menjadi angka aman. */
function angka(value: unknown): number {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
}

/** Konversi tanggal database menjadi ISO stabil. */
function tanggalIso(value: unknown): string {
    if (!value) return '';
    const date = value instanceof Date ? value : new Date(String(value));
    return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

/** Resolve grup dan organisasi aktif pengguna untuk membangun scope baris. */
export async function resolvePermintaanScope(
    knex: Knex,
    tenantId: string,
    userId: string,
): Promise<OrganisationScope> {
    const groups = await knex.schema.hasTable('fw_group_has_users')
        ? ((await knex('fw_group_has_users').where({ user_id: userId }).pluck('group_id')) as string[])
        : [];
    if (groups.some((group) => ['developer', 'admin-sistem', 'tim-pengadaan', 'approver'].includes(String(group)))) {
        return resolveOrganisationScope(groups, []);
    }
    // user_jabatan tanpa instansi_id — filter lewat organisasi.instansi_id
    const organisationIds =
        (await knex.schema.hasTable('user_jabatan')) && (await knex.schema.hasTable('organisasi'))
            ? ((await knex('user_jabatan as uj')
                  .join('organisasi as o', 'o.organisasi_id', 'uj.organisasi_id')
                  .where({ 'uj.user_id': userId, 'uj.active': 1 })
                  .where('o.instansi_id', tenantId)
                  .where('uj.waktu_mulai', '<=', knex.fn.now())
                  .where((builder) =>
                      builder.whereNull('uj.waktu_selesai').orWhere('uj.waktu_selesai', '>=', knex.fn.now()),
                  )
                  .pluck('uj.organisasi_id')) as string[])
            : [];
    return resolveOrganisationScope(groups, organisationIds);
}

/** Terapkan scope organisasi yang sudah diresolusi server. */
function applyScope(query: Knex.QueryBuilder, scope: OrganisationScope): Knex.QueryBuilder {
    if (scope.empty) return query.whereRaw('1 = 0');
    if (scope.kind === 'organisation') return query.whereIn('r.organisasi_id', scope.organisationIds);
    return query;
}

/** Terapkan filter bisnis dengan opsi facet yang mengabaikan dimensinya sendiri. */
function applyFilter(
    query: Knex.QueryBuilder,
    filter: PermintaanFilter,
    tables: Record<string, boolean>,
    options: { ignoreStatus?: boolean; ignoreMethod?: boolean } = {},
): Knex.QueryBuilder {
    query.andWhereRaw('EXTRACT(YEAR FROM r.created_at) = ?', [filter.tahun]);
    if (filter.tgl_from) query.andWhere('r.created_at', '>=', filter.tgl_from);
    if (filter.tgl_to) query.andWhereRaw('r.created_at < ?::date + 1', [filter.tgl_to]);
    if (filter.organisasi_id) query.andWhere('r.organisasi_id', filter.organisasi_id);
    if (!options.ignoreMethod && filter.metode_id) query.andWhere('r.metode_id', filter.metode_id);
    if (!options.ignoreStatus && filter.status) {
        if (filter.status === 'perlu_review') query.whereIn('r.request_status', ['pending', 'dikirim']);
        else if (filter.status === 'koreksi') query.andWhere('r.request_status', 'dikembalikan');
        else query.andWhere('r.request_status', filter.status);
    }
    if (filter.q) {
        const like = `%${filter.q.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_')}%`;
        query.andWhere((builder) => {
            builder.where('r.request_nomor', 'ilike', like).orWhere('r.request_judul', 'ilike', like);
            if (tables.organisasi) builder.orWhere('o.organisasi_nama', 'ilike', like);
            if (tables.md_metode) builder.orWhere('mm.metode_nama', 'ilike', like);
        });
    }
    return query;
}

/** Query PR tenant-wide lewat organisasi — request tidak punya instansi_id (skrip 386). */
function requestByTenant(knex: Knex, tenantId: string): Knex.QueryBuilder {
    return knex('request as r')
        .join('organisasi as o', 'o.organisasi_id', 'r.organisasi_id')
        .where(REQUEST_TENANT_COLUMN, tenantId);
}

/** Bangun query request tenant lengkap dengan join label opsional. */
function requestQuery(
    knex: Knex,
    tenantId: string,
    scope: OrganisationScope,
    filter: PermintaanFilter,
    tables: Record<string, boolean>,
    options: { ignoreStatus?: boolean; ignoreMethod?: boolean } = {},
): Knex.QueryBuilder {
    if (!tables.organisasi) return knex('request as r').whereRaw('1 = 0');
    let query = requestByTenant(knex, tenantId);
    if (tables.md_metode) {
        query = query.leftJoin('md_metode as mm', function joinMetode() {
            this.on('mm.metode_id', '=', 'r.metode_id').andOn('mm.instansi_id', '=', 'o.instansi_id');
        });
    }
    applyScope(query, scope);
    return applyFilter(query, filter, tables, options);
}

/** Periksa tabel yang dibutuhkan agar instalasi parsial memberi empty state. */
async function tableMap(knex: Knex): Promise<Record<string, boolean>> {
    const names = ['request', 'organisasi', 'md_metode'];
    const entries = await Promise.all(names.map(async (name) => [name, await knex.schema.hasTable(name)] as const));
    return Object.fromEntries(entries);
}

/** Payload ringkasan kosong yang tetap mempertahankan bentuk kontrak. */
function emptySummary(filter: PermintaanFilter, scope: OrganisationScope): LiveSummary {
    return {
        filter,
        scope,
        kartu: { total: 0, draft: 0, perlu_review: 0, koreksi: 0, ditolak: 0, disetujui: 0, total_nilai: 0 },
        metode_facet: [{ metode_id: '', nama: 'Semua', jumlah: 0 }],
        donut_metode: { labels: [], series: [] },
        bar_status: { labels: ['Draft', 'Perlu review', 'Koreksi', 'Ditolak', 'Disetujui'], series: [0, 0, 0, 0, 0] },
        tren_bulanan: BULAN.map((label, index) => ({ bulan: index + 1, label, jumlah: 0 })),
        organisasi: [],
        highlight: { metode_teratas: null, status_teratas: null, perlu_tindak_lanjut: 0, total_hps: 0 },
        insight: buildPermintaanInsight({ metodeNama: null, metodeJumlah: 0, disetujui: 0, belumSelesai: 0, organisasiPerhatian: null, organisasiPerhatianJumlah: 0 }),
        data_source: 'live',
        is_dummy: false,
    };
}

/** Ambil opsi filter yang sudah dibatasi scope pengguna. */
export async function getPermintaanOptionsLive(
    knex: Knex,
    tenantId: string,
    scope: OrganisationScope,
    params: Record<string, unknown>,
): Promise<LiveOptions> {
    const filter = parsePermintaanFilter(params);
    const tables = await tableMap(knex);
    if (!tables.request || !tables.organisasi || scope.empty) {
        return { tahun_options: [], organisasi: [], metode: [], status: [], scope, data_source: 'live', is_dummy: false };
    }
    const base = applyScope(requestByTenant(knex, tenantId), scope);
    const years = (await base.clone()
        .distinct(knex.raw('EXTRACT(YEAR FROM r.created_at)::int AS tahun'))
        .orderBy('tahun', 'desc')) as { tahun: number }[];
    const organisationIds = (await base.clone().whereNotNull('r.organisasi_id').distinct('r.organisasi_id').pluck('r.organisasi_id')) as string[];
    const methodIds = (await base.clone().whereNotNull('r.metode_id').distinct('r.metode_id').pluck('r.metode_id')) as string[];
    const organisations = tables.organisasi && organisationIds.length
        ? ((await knex('organisasi').where({ instansi_id: tenantId }).whereIn('organisasi_id', organisationIds)
            .orderBy('organisasi_nama').select('organisasi_id', 'organisasi_nama')) as LiveOptions['organisasi'])
        : [];
    const methods = tables.md_metode && methodIds.length
        ? ((await knex('md_metode').where({ instansi_id: tenantId }).whereIn('metode_id', methodIds)
            .orderBy('metode_nama').select('metode_id', 'metode_nama')) as LiveOptions['metode'])
        : [];
    const statuses = (await base.clone().whereNotNull('r.request_status').distinct('r.request_status').orderBy('r.request_status')) as { request_status: string }[];
    return {
        tahun_options: years.map((row) => Number(row.tahun)).filter(Boolean),
        organisasi: organisations,
        metode: methods,
        status: statuses.map((row) => row.request_status),
        scope,
        data_source: 'live',
        is_dummy: false,
    };
}

/** Ambil KPI, facet, chart, highlight, dan insight dari data request live. */
export async function getPermintaanSummaryLive(
    knex: Knex,
    tenantId: string,
    scope: OrganisationScope,
    params: Record<string, unknown>,
): Promise<LiveSummary> {
    const filter = parsePermintaanFilter(params);
    const tables = await tableMap(knex);
    if (!tables.request || !tables.organisasi || scope.empty) return emptySummary(filter, scope);
    const selectRows = (query: Knex.QueryBuilder) => query.select(
        'r.request_id', 'r.request_status', 'r.request_hps', 'r.metode_id', 'r.organisasi_id', 'r.created_at',
        knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, 'Tanpa metode') AS metode_nama` : `'Tanpa metode' AS metode_nama`),
        knex.raw(tables.organisasi ? `COALESCE(o.organisasi_nama, 'Tanpa organisasi') AS organisasi_nama` : `'Tanpa organisasi' AS organisasi_nama`),
    ) as Promise<Record<string, unknown>[]>;
    const rows = await selectRows(requestQuery(knex, tenantId, scope, filter, tables));
    /** Status facet mengabaikan status terpilih, tetapi mempertahankan filter lain. */
    const statusRows = await selectRows(requestQuery(knex, tenantId, scope, filter, tables, { ignoreStatus: true }));
    /** Metode facet mengabaikan metode terpilih, tetapi mempertahankan filter lain. */
    const methodRows = await selectRows(requestQuery(knex, tenantId, scope, filter, tables, { ignoreMethod: true }));

    const statusCounts = { draft: 0, perlu_review: 0, koreksi: 0, ditolak: 0, disetujui: 0 };
    for (const row of statusRows) {
        const group = kelompokStatusRequest(row.request_status);
        if (group !== 'lain') statusCounts[group] += 1;
    }
    const methodMap = new Map<string, { nama: string; jumlah: number }>();
    for (const row of methodRows) {
        const id = String(row.metode_id ?? '');
        const item = methodMap.get(id) ?? { nama: String(row.metode_nama ?? 'Tanpa metode'), jumlah: 0 };
        item.jumlah += 1;
        methodMap.set(id, item);
    }
    const mainMethodMap = new Map<string, number>();
    const mainStatusMap = new Map<string, number>();
    const organisationMap = new Map<string, { organisasi_id: string; organisasi_nama: string; jumlah: number; perhatian: number }>();
    const monthly = Array(12).fill(0) as number[];
    for (const row of rows) {
        const method = String(row.metode_nama ?? 'Tanpa metode');
        mainMethodMap.set(method, (mainMethodMap.get(method) ?? 0) + 1);
        const statusLabel = String(row.request_status ?? 'Tanpa status');
        mainStatusMap.set(statusLabel, (mainStatusMap.get(statusLabel) ?? 0) + 1);
        const orgId = String(row.organisasi_id ?? '');
        const org = organisationMap.get(orgId) ?? { organisasi_id: orgId, organisasi_nama: String(row.organisasi_nama ?? 'Tanpa organisasi'), jumlah: 0, perhatian: 0 };
        org.jumlah += 1;
        if (row.request_status === 'draft' || row.request_status === 'ditolak') org.perhatian += 1;
        organisationMap.set(orgId, org);
        const date = new Date(String(row.created_at));
        if (!Number.isNaN(date.getTime())) monthly[date.getMonth()] += 1;
    }
    const methods = [...methodMap].map(([metode_id, item]) => ({ metode_id, ...item })).sort((a, b) => b.jumlah - a.jumlah);
    const donut = [...mainMethodMap].sort((a, b) => b[1] - a[1]);
    const statusChart = [...mainStatusMap].sort((a, b) => b[1] - a[1]);
    const organisations = [...organisationMap.values()].sort((a, b) => b.jumlah - a.jumlah).slice(0, 12);
    const methodTop = methods[0] ?? null;
    const statusTop = statusChart[0] ?? null;
    const organisationAttention = [...organisationMap.values()].sort((a, b) => b.perhatian - a.perhatian)[0] ?? null;
    const totalValue = statusRows.reduce((sum, row) => sum + angka(row.request_hps), 0);
    const unresolved = statusCounts.draft + statusCounts.perlu_review + statusCounts.koreksi + statusCounts.ditolak;
    return {
        filter,
        scope,
        kartu: { total: statusRows.length, ...statusCounts, total_nilai: totalValue },
        metode_facet: [{ metode_id: '', nama: 'Semua', jumlah: methodRows.length }, ...methods],
        donut_metode: { labels: donut.map(([label]) => label), series: donut.map(([, value]) => value) },
        bar_status: { labels: statusChart.map(([label]) => label), series: statusChart.map(([, value]) => value) },
        tren_bulanan: BULAN.map((label, index) => ({ bulan: index + 1, label, jumlah: monthly[index] ?? 0 })),
        organisasi: organisations.map(({ perhatian: _perhatian, ...item }) => item),
        highlight: { metode_teratas: methodTop?.nama ?? null, status_teratas: statusTop?.[0] ?? null, perlu_tindak_lanjut: unresolved, total_hps: totalValue },
        insight: buildPermintaanInsight({
            metodeNama: methodTop?.nama ?? null,
            metodeJumlah: methodTop?.jumlah ?? 0,
            disetujui: statusCounts.disetujui,
            belumSelesai: unresolved,
            organisasiPerhatian: organisationAttention?.perhatian ? organisationAttention.organisasi_nama : null,
            organisasiPerhatianJumlah: organisationAttention?.perhatian ?? 0,
        }),
        data_source: 'live',
        is_dummy: false,
    };
}

/** Ambil satu halaman daftar monitoring dengan sort whitelist. */
export async function getPermintaanListLive(
    knex: Knex,
    tenantId: string,
    scope: OrganisationScope,
    params: Record<string, unknown>,
) {
    const filter = parsePermintaanFilter(params);
    const tables = await tableMap(knex);
    if (!tables.request || !tables.organisasi || scope.empty) return listResponse<PermintaanRow>([], 0, filter.page, filter.limit);
    const base = requestQuery(knex, tenantId, scope, filter, tables);
    const totalRow = (await base.clone().countDistinct({ count: 'r.request_id' }).first()) as Record<string, unknown> | undefined;
    const sort = resolveMonitoringSort(filter.sort_field, filter.sort_order);
    const rows = (await base
        .select(
            'r.request_id', 'r.request_nomor', 'r.request_judul', 'r.request_hps', 'r.request_status', 'r.created_at',
            knex.raw(tables.organisasi ? `COALESCE(o.organisasi_nama, '') AS organisasi_nama` : `'' AS organisasi_nama`),
            knex.raw(tables.md_metode ? `COALESCE(mm.metode_nama, '') AS metode_nama` : `'' AS metode_nama`),
        )
        .orderBy(sort.column, sort.dir)
        .offset((filter.page - 1) * filter.limit)
        .limit(filter.limit)) as Record<string, unknown>[];
    return listResponse(rows.map((row) => ({
        request_id: String(row.request_id ?? ''),
        request_nomor: String(row.request_nomor ?? ''),
        request_judul: String(row.request_judul ?? ''),
        organisasi_nama: String(row.organisasi_nama ?? ''),
        metode_nama: String(row.metode_nama ?? ''),
        created_at: tanggalIso(row.created_at),
        request_hps: angka(row.request_hps),
        request_status: String(row.request_status ?? ''),
    })), angka(totalRow?.count), filter.page, filter.limit);
}
