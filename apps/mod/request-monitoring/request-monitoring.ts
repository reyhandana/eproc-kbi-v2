import type { Knex } from 'knex';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import {
    listUserJabatanForRequest,
    resolveRequestWorkContext,
    type RequestWorkContext,
} from '../_shared/eprocRequestWorkContext.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    MONITOR_MSG,
    RUNNING_STATUSES,
    parseOrganisasiFilter,
    parseStatusFilter,
    parseTahunFilter,
    resolveMonitorSort,
} from './helpers.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Payload bisnis. */
type Params = Record<string, unknown>;

/** Tahun PR: tanggal pengajuan, fallback tanggal dibuat. */
const REQUEST_TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int';

/** Konteks jabatan aktif dari payload. */
async function workOf(knex: Knex, ctx: Ctx, params: Params = {}): Promise<RequestWorkContext> {
    return resolveRequestWorkContext(knex, { userId: ctx.userId }, params);
}

/** Angka count/sum Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel PR ada. */
async function assertSchema(knex: Knex): Promise<void> {
    if (!(await knex.schema.hasTable('request'))) {
        throw errValidate(MONITOR_MSG.NOT_AVAILABLE);
    }
}

/** Bootstrap modul. */
async function dataList() {
    return { ok: true, running_statuses: [...RUNNING_STATUSES] };
}

/**
 * Query dasar monitoring: PR berjalan pada seluruh unit se-instansi actor
 * (bukan scope jabatan/unit pribadi seperti modul `request`).
 */
function baseRunningAtInstansi(knex: Knex, instansiId: string): Knex.QueryBuilder {
    return knex('request as r')
        .join(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id')
        .whereIn('r.request_status', [...RUNNING_STATUSES])
        .andWhere('org.instansi_id', instansiId);
}

/** Daftar PR berjalan lintas unit se-instansi + ringkasan kartu. Tidak menulis data. */
async function monitorList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const work = await workOf(knex, ctx, params);
    if (!work.instansi_id) {
        throw errValidate(MONITOR_MSG.TENANT_MISSING);
    }
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrgTable = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    if (!hasOrgTable) {
        throw errValidate(MONITOR_MSG.NOT_AVAILABLE);
    }

    const { page, limit, offset } = parsePageLimit(params);
    const keyword = String(params.keyword ?? '').trim();
    const tahun = parseTahunFilter(params.tahun);
    const organisasi = parseOrganisasiFilter(params.organisasi_id ?? params.unit_id);
    const status = parseStatusFilter(params.request_status ?? params.status);
    if (!tahun.ok || !organisasi.ok || !status.ok) {
        throw errValidate(MONITOR_MSG.CHECK_FAILED);
    }

    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasNomor = await knex.schema.hasColumn('request', 'request_nomor');
    const hasHps = await knex.schema.hasColumn('request', 'request_hps');
    const hasKategori = await knex.schema.hasColumn('request', 'request_kategori');
    const hasJenisCol = await knex.schema.hasColumn('request', 'jenis_pengadaan_id');
    const hasJenis = hasJenisCol && (await knex.schema.hasTable(MD_TABLE.jenisPengadaan));
    const hasMetodeCol = await knex.schema.hasColumn('request', 'metode_id');
    const hasMetode = hasMetodeCol && (await knex.schema.hasTable(MD_TABLE.metode));
    const hasCreatedBy = await knex.schema.hasColumn('request', 'created_by');
    const hasUsers = hasCreatedBy && (await knex.schema.hasTable('fw_users'));

    // Hanya status berjalan — draft, revisi, dan ditolak tidak masuk pantauan ini.
    let q = baseRunningAtInstansi(knex, work.instansi_id);
    if (hasJenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'r.jenis_pengadaan_id');
    }
    if (hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as mt`, 'mt.metode_id', 'r.metode_id');
    }
    if (hasUsers) {
        q = q.leftJoin('fw_users as pemohon', 'pemohon.user_id', 'r.created_by');
    }

    if (tahun.tahun != null) {
        q = q.whereRaw(hasTanggal ? `${REQUEST_TAHUN_SQL} = ?` : 'EXTRACT(YEAR FROM r.created_at)::int = ?', [
            tahun.tahun,
        ]);
    }
    if (organisasi.id) {
        q = q.andWhere('r.organisasi_id', organisasi.id);
    }

    const kwCols = ['r.request_judul', 'org.organisasi_nama'];
    if (hasNomor) kwCols.push('r.request_nomor');
    if (hasUsers) kwCols.push('pemohon.nama');
    q = applyKeywordIlike(q, keyword, kwCols);

    // Kartu mengabaikan filter status agar angka per status tetap utuh.
    const hpsRow = hasHps
        ? ((await q.clone().clearSelect().clearOrder().sum({ s: 'r.request_hps' }).first()) as
              | Record<string, unknown>
              | undefined)
        : undefined;
    const totalHps = Number(hpsRow?.s ?? 0);
    const countsRaw = (await q
        .clone()
        .clearSelect()
        .clearOrder()
        .groupBy('r.request_status')
        .select('r.request_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const row of countsRaw) {
        statusCounts[String(row.request_status)] = countNum(row);
    }

    if (status.status) {
        q = q.andWhere('r.request_status', status.status);
    }

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveMonitorSort(params.sort_field, params.sort_order, {
        hasUnit: true,
        hasJenis,
        hasNomor,
        hasTanggal,
    });
    let ordered = q.clone();
    if (sort) {
        ordered = ordered.orderBy(sort.column, sort.dir).orderBy('r.request_id', 'asc');
    } else {
        ordered = ordered.orderBy('r.updated_at', 'desc');
    }

    const selectCols: (string | Knex.Raw)[] = [
        'r.request_id',
        'r.request_judul',
        'r.request_status',
        'r.updated_at',
        'r.created_at',
        'r.organisasi_id',
        knex.raw('org.organisasi_nama as unit_nama'),
    ];
    if (hasNomor) selectCols.push('r.request_nomor');
    if (hasTanggal) selectCols.push('r.request_tanggal');
    if (hasHps) selectCols.push('r.request_hps');
    if (hasKategori) selectCols.push('r.request_kategori');
    if (hasJenis) selectCols.push('jp.jenis_pengadaan_nama');
    if (hasMetode) selectCols.push('mt.metode_nama');
    if (hasUsers) selectCols.push(knex.raw('pemohon.nama as pemohon_nama'));

    const rows = (await ordered.limit(limit).offset(offset).select(selectCols)) as Record<string, unknown>[];

    const tahunRows = (await baseRunningAtInstansi(knex, work.instansi_id)
        .distinct(knex.raw(`${hasTanggal ? REQUEST_TAHUN_SQL : 'EXTRACT(YEAR FROM r.created_at)::int'} as tahun`))
        .orderBy('tahun', 'desc')) as Record<string, unknown>[];
    const tahunOptions = tahunRows.map((row) => Number(row.tahun)).filter((n) => Number.isFinite(n));

    const unitOptions = (await baseRunningAtInstansi(knex, work.instansi_id)
        .whereNotNull('r.organisasi_id')
        .groupBy('org.organisasi_id', 'org.organisasi_nama')
        .orderBy('org.organisasi_nama', 'asc')
        .select('org.organisasi_id', 'org.organisasi_nama')) as Record<string, unknown>[];

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            total_hps: totalHps,
            tahun_options: tahunOptions,
            unit_options: unitOptions,
        },
    };
}

/** Modul monitoring Purchase Request. */
const requestMonitoringModule = {
    module_id: 'request-monitoring' as const,

    /** Dispatch option/action. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Params = {}) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        switch (actionId) {
            case 'data_list':
                return dataList();
            case 'user_jabatan_list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
            case 'monitor_list':
                return monitorList(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default requestMonitoringModule;
