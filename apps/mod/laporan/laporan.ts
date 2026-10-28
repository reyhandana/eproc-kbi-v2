/**
 * Handler modul laporan — rekap read-only + payload export CSV.
 */

import type { Knex } from 'knex';
import {
    resolveActorTenantId,
    userJabatanListForModule,
} from '../_shared/eprocRequestWorkContext.js';
import { MD_TABLE } from '../_shared/eprocMdHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    isReportType,
    LAPORAN_MSG,
    REPORT_CATALOG,
    resolvePeriod,
    type ReportTypeId,
} from './helpers.js';

/** Context dispatcher. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Tenant konfigurasi dari penempatan jabatan aktif. */
async function tenantOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorTenantId(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(LAPORAN_MSG.TENANT);
    }
}

/** Batas akhir hari untuk filter created_at (<= to 23:59:59). */
function toEndIso(ymd: string): string {
    return `${ymd}T23:59:59.999Z`;
}

/** Filter created_at dalam rentang. */
function applyCreatedRange(q: Knex.QueryBuilder, from: string, to: string, col = 'created_at') {
    return q.where(col, '>=', `${from}T00:00:00.000Z`).andWhere(col, '<=', toEndIso(to));
}

/** Katalog jenis laporan. */
async function dataList() {
    return {
        module_id: 'laporan',
        reports: REPORT_CATALOG.map((r) => ({ id: r.id, label: r.label })),
        export: 'csv',
    };
}

/** Rekap request per status (+ total HPS). */
async function lapRequest(knex: Knex, tenantId: string, from: string, to: string) {
    if (!(await knex.schema.hasTable('request'))) {
        return { period: { from, to }, columns: ['status', 'jumlah', 'total_hps'], rows: [] };
    }
    let q = knex('request').where({ tenant_id: tenantId });
    q = applyCreatedRange(q, from, to);
    const rows = (await q
        .select('request_status as status')
        .count('* as jumlah')
        .sum({ total_hps: 'request_hps' })
        .groupBy('request_status')
        .orderBy('request_status')) as Record<string, unknown>[];
    return {
        period: { from, to },
        columns: ['status', 'jumlah', 'total_hps'],
        rows: rows.map((r) => ({
            status: String(r.status ?? ''),
            jumlah: Number(r.jumlah ?? 0),
            total_hps: Number(r.total_hps ?? 0),
        })),
    };
}

/** Rekap paket/pengadaan per status. */
async function lapPengadaan(knex: Knex, tenantId: string, from: string, to: string, metodeId?: string) {
    if (!(await knex.schema.hasTable('paket'))) {
        return { period: { from, to }, columns: ['status', 'jumlah', 'total_hps'], rows: [] };
    }
    let q = knex('paket').where({ tenant_id: tenantId });
    q = applyCreatedRange(q, from, to);
    if (metodeId) q = q.andWhere({ metode_id: metodeId });
    const rows = (await q
        .select('paket_status as status')
        .count('* as jumlah')
        .sum({ total_hps: 'paket_hps' })
        .groupBy('paket_status')
        .orderBy('paket_status')) as Record<string, unknown>[];
    return {
        period: { from, to },
        columns: ['status', 'jumlah', 'total_hps'],
        rows: rows.map((r) => ({
            status: String(r.status ?? ''),
            jumlah: Number(r.jumlah ?? 0),
            total_hps: Number(r.total_hps ?? 0),
        })),
    };
}

/** Rekap vendor per status + rata rating. */
async function lapVendor(knex: Knex, tenantId: string, from: string, to: string) {
    if (!(await knex.schema.hasTable('vendor'))) {
        return { period: { from, to }, columns: ['status', 'jumlah', 'rating_rata'], rows: [] };
    }
    let q = knex('vendor').where({ tenant_id: tenantId });
    q = applyCreatedRange(q, from, to);
    const rows = (await q
        .select('vendor_status as status')
        .count('* as jumlah')
        .avg({ rating_rata: 'vendor_rating_rata' })
        .groupBy('vendor_status')
        .orderBy('vendor_status')) as Record<string, unknown>[];
    return {
        period: { from, to },
        columns: ['status', 'jumlah', 'rating_rata'],
        rows: rows.map((r) => ({
            status: String(r.status ?? ''),
            jumlah: Number(r.jumlah ?? 0),
            rating_rata: r.rating_rata == null ? null : Number(Number(r.rating_rata).toFixed(2)),
        })),
    };
}

/** Matriks metode × jenis (join lemah via evaluasi_metode_id). */
async function lapMetodeJenis(knex: Knex, tenantId: string, from: string, to: string) {
    const columns = ['metode', 'jenis', 'jumlah', 'total_hps'];
    if (!(await knex.schema.hasTable('paket')) || !(await knex.schema.hasTable(MD_TABLE.metode))) {
        return { period: { from, to }, columns, rows: [] };
    }
    let q = knex('paket as p')
        .join(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .where('p.tenant_id', tenantId);
    q = applyCreatedRange(q, from, to, 'p.created_at');
    if (await knex.schema.hasTable(MD_TABLE.jenisPengadaan)) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as j`, function joinJenis() {
            this.on('j.evaluasi_metode_id', '=', 'p.evaluasi_metode_id').andOn(
                'j.tenant_id',
                '=',
                'p.tenant_id',
            );
        });
        const rows = (await q
            .select(
                knex.raw('m.metode_nama as metode'),
                knex.raw("COALESCE(j.jenis_pengadaan_nama, '(tanpa jenis)') as jenis"),
            )
            .count('* as jumlah')
            .sum({ total_hps: 'p.paket_hps' })
            .groupBy('m.metode_nama', 'j.jenis_pengadaan_nama')
            .orderBy(['m.metode_nama', 'j.jenis_pengadaan_nama'])) as Record<string, unknown>[];
        return {
            period: { from, to },
            columns,
            rows: rows.map((r) => ({
                metode: String(r.metode ?? ''),
                jenis: String(r.jenis ?? ''),
                jumlah: Number(r.jumlah ?? 0),
                total_hps: Number(r.total_hps ?? 0),
            })),
        };
    }
    const rows = (await q
        .select(knex.raw('m.metode_nama as metode'))
        .count('* as jumlah')
        .sum({ total_hps: 'p.paket_hps' })
        .groupBy('m.metode_nama')
        .orderBy('m.metode_nama')) as Record<string, unknown>[];
    return {
        period: { from, to },
        columns,
        rows: rows.map((r) => ({
            metode: String(r.metode ?? ''),
            jenis: '(semua)',
            jumlah: Number(r.jumlah ?? 0),
            total_hps: Number(r.total_hps ?? 0),
        })),
    };
}

/** Rekap kontrak per status. */
async function lapKontrak(knex: Knex, tenantId: string, from: string, to: string) {
    if (!(await knex.schema.hasTable('contract'))) {
        return { period: { from, to }, columns: ['status', 'jumlah', 'total_nilai'], rows: [] };
    }
    let q = knex('contract').where({ tenant_id: tenantId });
    q = applyCreatedRange(q, from, to);
    const rows = (await q
        .select('contract_status as status')
        .count('* as jumlah')
        .sum({ total_nilai: 'contract_nilai' })
        .groupBy('contract_status')
        .orderBy('contract_status')) as Record<string, unknown>[];
    return {
        period: { from, to },
        columns: ['status', 'jumlah', 'total_nilai'],
        rows: rows.map((r) => ({
            status: String(r.status ?? ''),
            jumlah: Number(r.jumlah ?? 0),
            total_nilai: Number(r.total_nilai ?? 0),
        })),
    };
}

/** Kinerja paket: lead time & HPS (paket selesai / berjalan). */
async function lapKinerja(knex: Knex, tenantId: string, from: string, to: string) {
    const columns = ['judul', 'status', 'hps', 'hari_berjalan', 'pic'];
    if (!(await knex.schema.hasTable('paket'))) {
        return { period: { from, to }, columns, rows: [] };
    }
    const hasDetail = await knex.schema.hasTable('paket_detail');
    let q = knex('paket as p').where('p.tenant_id', tenantId);
    q = applyCreatedRange(q, from, to, 'p.created_at');
    if (hasDetail) {
        q = q.leftJoin('paket_detail as d', 'd.paket_id', 'p.paket_id');
    }
    const selectCols: (string | Knex.Raw)[] = [
        'p.paket_judul as judul',
        'p.paket_status as status',
        'p.paket_hps as hps',
        'p.paket_pic_user_id as pic',
        'p.created_at',
        hasDetail
            ? knex.raw('d.paket_tanggal_selesai as tgl_selesai')
            : knex.raw('NULL::timestamptz as tgl_selesai'),
    ];
    const rows = (await q
        .select(selectCols)
        .whereIn('p.paket_status', ['berjalan', 'evaluasi', 'selesai'])
        .orderBy('p.created_at', 'desc')
        .limit(200)) as Record<string, unknown>[];

    return {
        period: { from, to },
        columns,
        rows: rows.map((r) => {
            const created = r.created_at ? new Date(String(r.created_at)) : null;
            const end = r.tgl_selesai ? new Date(String(r.tgl_selesai)) : new Date();
            const hari =
                created && !Number.isNaN(created.getTime())
                    ? Math.max(0, Math.round((end.getTime() - created.getTime()) / 86400000))
                    : null;
            return {
                judul: String(r.judul ?? ''),
                status: String(r.status ?? ''),
                hps: Number(r.hps ?? 0),
                hari_berjalan: hari,
                pic: r.pic == null ? '' : String(r.pic),
            };
        }),
    };
}

/** Rekap tiket helpdesk vendor. */
async function lapHelpdesk(knex: Knex, tenantId: string, from: string, to: string) {
    if (!(await knex.schema.hasTable('vendor_tiket'))) {
        return { period: { from, to }, columns: ['status', 'jumlah'], rows: [] };
    }
    let q = knex('vendor_tiket').where({ tenant_id: tenantId });
    q = applyCreatedRange(q, from, to);
    const rows = (await q
        .select('vendor_tiket_status as status')
        .count('* as jumlah')
        .groupBy('vendor_tiket_status')
        .orderBy('vendor_tiket_status')) as Record<string, unknown>[];
    return {
        period: { from, to },
        columns: ['status', 'jumlah'],
        rows: rows.map((r) => ({
            status: String(r.status ?? ''),
            jumlah: Number(r.jumlah ?? 0),
        })),
    };
}

/** Dispatch report type → payload. */
async function runReport(
    knex: Knex,
    tenantId: string,
    reportType: ReportTypeId,
    params: Record<string, unknown>,
) {
    const { from, to } = resolvePeriod(params);
    const metodeId = params.metode_id ? String(params.metode_id) : undefined;
    switch (reportType) {
        case 'request':
            return lapRequest(knex, tenantId, from, to);
        case 'pengadaan':
            return lapPengadaan(knex, tenantId, from, to, metodeId);
        case 'vendor':
            return lapVendor(knex, tenantId, from, to);
        case 'metode_jenis':
            return lapMetodeJenis(knex, tenantId, from, to);
        case 'kontrak':
            return lapKontrak(knex, tenantId, from, to);
        case 'kinerja':
            return lapKinerja(knex, tenantId, from, to);
        case 'helpdesk':
            return lapHelpdesk(knex, tenantId, from, to);
        default:
            throw errValidate(LAPORAN_MSG.REPORT_TYPE);
    }
}

/** Export: sama seperti lap_* + meta report_type. */
async function lapExport(knex: Knex, tenantId: string, params: Record<string, unknown>) {
    const reportType = String(params.report_type ?? '').trim();
    if (!isReportType(reportType)) {
        throw errValidate(LAPORAN_MSG.REPORT_TYPE);
    }
    const data = await runReport(knex, tenantId, reportType, params);
    return {
        report_type: reportType,
        ...data,
    };
}

/** Modul Node laporan. */
const laporanModule = {
    /** Otorisasi lalu dispatch. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const p = params ?? {};

        switch (key) {
            case 'user_jabatan_list':
                return userJabatanListForModule(knex, { userId: ctx.userId }, p);
            case 'data.list':
                return dataList();
            case 'lap.request':
                return runReport(knex, await tenantOf(knex, ctx, p), 'request', p);
            case 'lap.pengadaan':
                return runReport(knex, await tenantOf(knex, ctx, p), 'pengadaan', p);
            case 'lap.vendor':
                return runReport(knex, await tenantOf(knex, ctx, p), 'vendor', p);
            case 'lap.metode_jenis':
                return runReport(knex, await tenantOf(knex, ctx, p), 'metode_jenis', p);
            case 'lap.kontrak':
                return runReport(knex, await tenantOf(knex, ctx, p), 'kontrak', p);
            case 'lap.kinerja':
                return runReport(knex, await tenantOf(knex, ctx, p), 'kinerja', p);
            case 'lap.helpdesk':
                return runReport(knex, await tenantOf(knex, ctx, p), 'helpdesk', p);
            case 'lap.export':
                return lapExport(knex, await tenantOf(knex, ctx, p), p);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default laporanModule;
