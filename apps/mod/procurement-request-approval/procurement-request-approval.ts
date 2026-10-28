import type { Knex } from 'knex';
import { MD_TABLE, requireUuid } from '../_shared/eprocMdHelpers.js';
import { approvalDecide, approvalGet } from '../_shared/eprocProcReqApprovalInbox.js';
import {
    parseApprovalStatus,
    resolveApprovalSort,
    PROC_REQ_APPROVAL_MSG,
} from '../_shared/eprocProcReqApprovalHelpers.js';
import { PROC_REQ_TIPE_DOKUMEN } from '../_shared/eprocProcReqHelpers.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { listUserJabatanForRequest, resolveActorInstansiId } from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** Tahun anggaran paket (fallback tahun dibuat). */
const TAHUN_SQL = 'COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int)';

/** `instansi_id` actor login (jabatan aktif). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown> = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(PROC_REQ_APPROVAL_MSG.INSTANSI);
    }
}

/** Ambil angka count/sum Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel approval + paket tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['approval_tugas', 'approval_instance', 'paket']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Daftar tugas approval paket milik user: filter, urut, paginasi + ringkasan personal. */
async function approvalList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const status = parseApprovalStatus(params.status ?? params.filter);
    const keyword = String(params.keyword ?? '').trim();

    /** Query dasar: tugas milik user untuk instance tipe procurement_request → tabel paket. */
    const base = () =>
        knex('approval_tugas as t')
            .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
            .joinRaw('JOIN paket p ON p.paket_id::text = i.approval_instance_dokumen_id::text ')
            .leftJoin('fw_users as u', 'u.user_id', 'i.created_by')
            .leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id')
            .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
            .where({
                't.instansi_id': tenantId,
                't.approval_tugas_user_id': ctx.userId,
                'i.approval_instance_tipe_dokumen': PROC_REQ_TIPE_DOKUMEN,
            });

    const countRows = (await base().groupBy('t.approval_tugas_status').select('t.approval_tugas_status').count({ c: '*' })) as Record<
        string,
        unknown
    >[];
    const statusCounts: Record<string, number> = {};
    for (const r of countRows) {
        statusCounts[String(r.approval_tugas_status)] = countNum(r);
    }
    const hpsRow = (await base().where('t.approval_tugas_status', 'menunggu').sum({ s: 'p.paket_hps' }).first()) as
        | Record<string, unknown>
        | undefined;
    const tahunRows = (await base().distinct(knex.raw(`${TAHUN_SQL} as tahun`))) as Record<string, unknown>[];
    const tahunOptions = [...new Set(tahunRows.map((r) => Number(r.tahun)).filter((n) => Number.isFinite(n)))].sort((a, b) => b - a);
    const unitRows = (await base().whereNotNull('org.organisasi_id').distinct('org.organisasi_id', 'org.organisasi_nama')) as Record<
        string,
        unknown
    >[];
    const unitOptions = unitRows
        .map((r) => ({ organisasi_id: String(r.organisasi_id), organisasi_nama: String(r.organisasi_nama ?? '') }))
        .sort((a, b) => a.organisasi_nama.localeCompare(b.organisasi_nama));
    const metodeRows = (await base().whereNotNull('m.metode_id').distinct('m.metode_id', 'm.metode_nama')) as Record<string, unknown>[];
    const metodeOptions = metodeRows
        .map((r) => ({ metode_id: String(r.metode_id), metode_nama: String(r.metode_nama ?? '') }))
        .sort((a, b) => a.metode_nama.localeCompare(b.metode_nama));

    let q = base();
    if (status === 'selesai') {
        q = q.whereIn('t.approval_tugas_status', ['disetujui', 'ditolak', 'dikembalikan']);
    } else if (status !== 'semua') {
        q = q.andWhere('t.approval_tugas_status', status);
    }
    const tahunRaw = String(params.tahun ?? '').trim();
    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) {
            throw errValidate('Tahun tidak valid.');
        }
        q = q.whereRaw(`${TAHUN_SQL} = ?`, [tahun]);
    }
    const unitFilter = String(params.organisasi_id ?? params.unit ?? '').trim();
    if (unitFilter !== '' && /^[0-9a-f-]{36}$/i.test(unitFilter)) {
        q = q.andWhere('p.organisasi_id', unitFilter);
    }
    const metodeFilter = String(params.metode_id ?? '').trim();
    if (metodeFilter !== '') {
        q = q.andWhere('p.metode_id', requireUuid(metodeFilter));
    }
    q = applyKeywordIlike(q, keyword, ['p.paket_judul', 'p.paket_kode']);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveApprovalSort(params.sort_field, params.sort_order, true);
    let ordered = q.clone().select(
        't.approval_tugas_id',
        't.approval_tugas_urutan',
        't.approval_tugas_status',
        't.updated_at as diputuskan_pada',
        'i.approval_instance_id',
        'i.created_at as diajukan_pada',
        'p.paket_id as proc_req_id',
        'p.paket_kode as proc_req_nomor',
        'p.paket_judul as proc_req_judul',
        'p.paket_pola as proc_req_pola',
        'p.paket_status as proc_req_status',
        'p.paket_hps as hps',
        'p.paket_struktur_lingkup as struktur_lingkup',
        knex.raw(`${TAHUN_SQL} as tahun`),
        'u.nama as pemohon_nama',
        'org.organisasi_id',
        'org.organisasi_nama as unit_nama',
        'm.metode_id',
        'm.metode_nama',
    );
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('t.approval_tugas_id', 'asc')
        : ordered.orderBy('i.created_at', 'desc');
    const rows = await ordered.limit(limit).offset(offset);

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            hps_menunggu: Number(hpsRow?.s ?? 0),
            tahun_options: tahunOptions,
            unit_options: unitOptions,
            metode_options: metodeOptions,
        },
    };
}

/** Handler modul Review Paket (daftar; keputusan di procurement-paket-view). */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;
    await ctx.authorize(ctx.moduleId, `${option}_${action}`);

    switch (key) {
        case 'user_jabatan.list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'data.list':
        case 'approval.list':
            return approvalList(knex, ctx, params);
        case 'approval.get':
            return approvalGet(knex, ctx, params);
        case 'approval.decide':
            return approvalDecide(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
