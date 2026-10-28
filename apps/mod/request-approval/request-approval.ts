import type { Knex } from 'knex';
import { workflowKeyForTipeDokumen } from '../_shared/eprocApproval.js';
import {
    approvalDecide,
    approvalGet,
    REQUEST_APPROVAL_MSG,
} from '../_shared/eprocRequestApprovalInbox.js';
import { REQUEST_TIPE_DOKUMEN } from '../_shared/eprocRequestApproval.js';
import { resolveRequestWorkContext } from '../_shared/eprocRequestWorkContext.js';
import { WF_TABLE } from '../_shared/eprocWorkflowTypes.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    mapWmeTaskStatusUi,
    parseApprovalStatus,
    resolveApprovalSort,
    type ApprovalStatusFilter,
} from './request-approval-helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** Tahun PR: tanggal pengajuan, fallback tanggal dibuat (sama `requestList`). */
const REQUEST_TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int';

/** Cache ada-tidaknya kolom request_nomor. */
let nomorColumnCache: boolean | null = null;

/** Tenant konfigurasi workflow/MD dari penempatan jabatan aktif (auto bila hanya satu). */
async function configTenantOf(knex: Knex, ctx: Ctx, params: Params): Promise<string> {
    const work = await resolveRequestWorkContext(knex, { userId: ctx.userId }, params ?? {});
    return work.config_tenant_id;
}

/** Ambil angka count/sum Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ekspresi tahun; tanpa kolom tanggal pakai tahun created_at. */
function tahunExpr(hasTanggal: boolean): string {
    return hasTanggal ? REQUEST_TAHUN_SQL : 'EXTRACT(YEAR FROM r.created_at)::int';
}

/** Join keputusan terakhir per task (untuk status UI dan filter selesai). */
function joinLastDecision(q: Knex.QueryBuilder, knex: Knex): Knex.QueryBuilder {
    return q.leftJoin(
        knex.raw(`LATERAL (
            SELECT wd.decision AS last_decision
            FROM ${WF_TABLE.decisions} wd
            WHERE wd.task_id = t.id
            ORDER BY wd.decided_at DESC
            LIMIT 1
        ) AS wd_last ON true`),
    );
}

/** Terapkan filter status inbox pada query tugas WME. */
function applyApprovalStatusFilter(q: Knex.QueryBuilder, status: ApprovalStatusFilter): Knex.QueryBuilder {
    if (status === 'menunggu') {
        return q.whereIn('t.status', ['OPEN', 'CLAIMED']);
    }
    if (status === 'tertunda') {
        return q.andWhere('t.status', 'PENDING');
    }
    if (status === 'disetujui') {
        return q
            .where('t.status', 'COMPLETED')
            .whereIn('wd_last.last_decision', ['APPROVE', 'VERIFY']);
    }
    if (status === 'ditolak') {
        return q.where('t.status', 'COMPLETED').andWhere('wd_last.last_decision', 'REJECT');
    }
    if (status === 'dikembalikan') {
        return q.andWhere('wd_last.last_decision', 'RETURN_FOR_REVISION');
    }
    if (status === 'selesai') {
        return q.whereNotIn('t.status', ['OPEN', 'CLAIMED', 'PENDING']);
    }
    return q;
}

/** Pastikan tabel workflow + request tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of [WF_TABLE.tasks, WF_TABLE.instances, 'request']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(REQUEST_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Apakah request sudah punya kolom request_nomor. */
async function hasNomorColumn(knex: Knex): Promise<boolean> {
    if (nomorColumnCache === null) {
        nomorColumnCache = await knex.schema.hasColumn('request', 'request_nomor');
    }
    return nomorColumnCache;
}

/** Daftar tugas approval PR milik user: filter, urut, paginasi + ringkasan personal. */
async function approvalList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await configTenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const status = parseApprovalStatus(params.status ?? params.filter);
    const keyword = String(params.keyword ?? '').trim();
    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasNomor = await hasNomorColumn(knex);
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrg = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    const hasUnitId = await knex.schema.hasColumn('request', 'unit_id');
    const hasPagu = await knex.schema.hasColumn('request', 'request_pagu');
    const hasJabatanNama = await knex.schema.hasColumn('request', 'jabatan_nama');
    const hasRequestUserId = await knex.schema.hasColumn('request', 'user_id');
    const tahunSql = tahunExpr(hasTanggal);

    const wfKey = workflowKeyForTipeDokumen(REQUEST_TIPE_DOKUMEN);

    /** Query dasar: tugas milik user untuk instance tipe request (WME). */
    const base = () => {
        let q = knex(`${WF_TABLE.tasks} as t`)
            .join(`${WF_TABLE.instances} as i`, 'i.id', 't.instance_id')
            .joinRaw('JOIN request r ON r.request_id::text = i.entity_id::text')
            .where({
                't.tenant_id': tenantId,
                't.assigned_user_id': ctx.userId,
                'i.workflow_key': wfKey,
            });
        // Nama konseptor: prefer user_id snapshot request, fallback starter instance.
        q = hasRequestUserId
            ? q.joinRaw('LEFT JOIN fw_users AS u ON u.user_id = COALESCE(r.user_id, i.started_by)')
            : q.leftJoin('fw_users as u', 'u.user_id', 'i.started_by');
        if (hasOrg) {
            q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
        }
        return q;
    };

    const countRows = (await joinLastDecision(base(), knex)
        .groupBy('t.status', 'wd_last.last_decision')
        .select('t.status', knex.raw('wd_last.last_decision as last_decision'))
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countRows) {
        const ui = mapWmeTaskStatusUi(String(r.status), r.last_decision as string | null);
        statusCounts[ui] = (statusCounts[ui] ?? 0) + countNum(r);
    }
    const anggaranCol = hasPagu ? 'r.request_pagu' : 'r.request_hps';
    const anggaranRow = (await base()
        .whereIn('t.status', ['OPEN', 'CLAIMED'])
        .sum({ s: anggaranCol })
        .first()) as Record<string, unknown> | undefined;

    const tahunRows = (await base().distinct(knex.raw(`${tahunSql} as tahun`))) as Record<string, unknown>[];
    const tahunOptions = [...new Set(tahunRows.map((r) => Number(r.tahun)).filter((n) => Number.isFinite(n)))].sort(
        (a, b) => b - a,
    );
    const unitRows = hasOrg
        ? ((await base()
              .whereNotNull('org.organisasi_id')
              .distinct('org.organisasi_id', 'org.organisasi_nama')) as Record<string, unknown>[])
        : [];
    const unitOptions = unitRows
        .map((r) => ({
            organisasi_id: String(r.organisasi_id),
            organisasi_nama: String(r.organisasi_nama ?? ''),
        }))
        .sort((a, b) => a.organisasi_nama.localeCompare(b.organisasi_nama));

    let q = applyApprovalStatusFilter(joinLastDecision(base(), knex), status);
    const tahunRaw = String(params.tahun ?? params.request_tahun ?? '').trim();
    if (tahunRaw !== '') {
        const tahun = Number(tahunRaw);
        if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 3000) {
            throw errValidate('Tahun tidak valid.');
        }
        q = q.whereRaw(`${tahunSql} = ?`, [tahun]);
    }
    const unitFilter = String(params.organisasi_id ?? params.unit ?? '').trim();
    if (unitFilter !== '') {
        if (hasOrgCol && /^[0-9a-f-]{36}$/i.test(unitFilter)) {
            q = q.andWhere('r.organisasi_id', unitFilter);
        } else if (hasUnitId) {
            q = q.andWhere('r.unit_id', unitFilter);
        } else if (hasOrg) {
            q = q.andWhere('org.organisasi_nama', unitFilter);
        }
    }
    const kwCols = [
        'r.request_judul',
        'u.nama',
        ...(hasJabatanNama ? ['r.jabatan_nama'] : []),
        ...(hasNomor ? ['r.request_nomor'] : []),
    ];
    q = applyKeywordIlike(q, keyword, kwCols);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveApprovalSort(params.sort_field, params.sort_order, hasOrg);
    const selectCols: (string | Knex.Raw)[] = [
        knex.raw('t.id::text as approval_tugas_id'),
        knex.raw('t.urutan as approval_tugas_urutan'),
        knex.raw('t.status as task_status_raw'),
        knex.raw('wd_last.last_decision as last_decision'),
        't.updated_at as diputuskan_pada',
        knex.raw('i.id::text as approval_instance_id'),
        knex.raw('i.started_at as diajukan_pada'),
        knex.raw('r.request_id::text as request_id'),
        'r.request_judul',
        'r.request_hps',
        'r.request_status',
        'r.request_deskripsi',
        knex.raw(`${tahunSql} as tahun`),
        'u.nama as pemohon_nama',
    ];
    if (hasPagu) selectCols.push('r.request_pagu');
    if (hasJabatanNama) selectCols.push('r.jabatan_nama');
    if (hasNomor) selectCols.push('r.request_nomor');
    if (hasOrg) selectCols.push('org.organisasi_id', 'org.organisasi_nama as unit_nama');
    let ordered = q.clone().select(selectCols);
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('t.id', 'asc')
        : ordered.orderBy('i.started_at', 'desc');
    const rawRows = (await ordered.limit(limit).offset(offset)) as Record<string, unknown>[];
    const rows = rawRows.map((r) => ({
        ...r,
        /** Pastikan PK string agar payload buka request-view tidak kosong. */
        request_id: String(r.request_id ?? '').trim(),
        approval_tugas_id: String(r.approval_tugas_id ?? '').trim(),
        approval_tugas_status: mapWmeTaskStatusUi(
            String(r.task_status_raw ?? ''),
            r.last_decision as string | null,
        ),
        /** Anggaran tampilan: pagu, fallback HPS. */
        request_anggaran: r.request_pagu != null && r.request_pagu !== '' ? r.request_pagu : r.request_hps,
    }));

    const anggaranMenunggu = Number(anggaranRow?.s ?? 0);
    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            anggaran_menunggu: anggaranMenunggu,
            /** Alias lama untuk kompatibilitas UI ringkasan. */
            hps_menunggu: anggaranMenunggu,
            tahun_options: tahunOptions,
            unit_options: unitOptions,
        },
    };
}

/** Modul approval Purchase Request (daftar + get/decide lewat _shared). */
const requestApprovalModule = {
    module_id: 'request-approval' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Params) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'data.list':
                return { ok: true };
            case 'approval.list':
                return approvalList(knex, ctx, params);
            case 'approval.get':
                return approvalGet(knex, ctx, params);
            case 'approval.decide':
                return approvalDecide(knex, ctx, params);
            default:
                throw new Error(`ERR_ACTION_404: ${actionId}`);
        }
    },
};

export default requestApprovalModule;
