import type { Knex } from 'knex';
import { decideApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE, requireUuid } from '../_shared/eprocMdHelpers.js';
import {
    loadRequestApprovalAktivitas,
    loadRequestApprovalTimeline,
    REQUEST_TIPE_DOKUMEN,
    syncRequestApproval,
} from '../_shared/eprocRequestApproval.js';
import { STR_TABLE } from '../_shared/eprocStruktur.js';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    decisionMessage,
    mapDecideError,
    parseApprovalStatus,
    parseCatatan,
    parseKeputusan,
    resolveApprovalSort,
    REQUEST_APPROVAL_MSG,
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

/** tenant_id sesi — pesan ramah bila meta kosong. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Ambil angka count/sum Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Ekspresi tahun; tanpa kolom tanggal pakai tahun created_at. */
function tahunExpr(hasTanggal: boolean): string {
    return hasTanggal ? REQUEST_TAHUN_SQL : 'EXTRACT(YEAR FROM r.created_at)::int';
}

/** Pastikan tabel approval + request tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['approval_tugas', 'approval_instance', 'request']) {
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

/** Tulis jejak audit entitas request bila tabel tersedia. */
async function audit(
    knex: Knex,
    ctx: Ctx,
    tenantId: string,
    id: string,
    action: string,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId,
        entity: 'request',
        id,
        action,
        before: null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Tugas milik user login untuk instance tipe request (422 bila tidak ada / bukan milik). */
async function ownTugas(
    knex: Knex | Knex.Transaction,
    tenantId: string,
    tugasId: string,
    userId: string,
): Promise<{ tugas: Record<string, unknown>; instance: Record<string, unknown> }> {
    const tugas = (await knex('approval_tugas').where({ approval_tugas_id: tugasId, tenant_id: tenantId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!tugas) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_FOUND);
    }
    if (String(tugas.approval_tugas_user_id) !== userId) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_OWNER);
    }
    const instance = (await knex('approval_instance')
        .where({ approval_instance_id: tugas.approval_instance_id, tenant_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance || String(instance.approval_instance_tipe_dokumen) !== REQUEST_TIPE_DOKUMEN) {
        throw errValidate(REQUEST_APPROVAL_MSG.BUKAN_REQUEST);
    }
    return { tugas, instance };
}

/** Header PR + unit, metode, tahun, detail, dan lingkup ringkas. */
async function loadRequest(
    knex: Knex | Knex.Transaction,
    tenantId: string,
    requestId: string,
): Promise<Record<string, unknown>> {
    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrg = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    const hasMetodeCol = await knex.schema.hasColumn('request', 'metode_id');
    const hasMetode = hasMetodeCol && (await knex.schema.hasTable(MD_TABLE.metode));

    let q = knex('request as r').where({ 'r.request_id': requestId, 'r.tenant_id': tenantId });
    const cols: (string | Knex.Raw)[] = ['r.*', knex.raw(`${tahunExpr(hasTanggal)} as tahun`)];
    if (hasOrg) {
        q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
        cols.push('org.organisasi_nama as unit_nama');
    }
    if (hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'r.metode_id');
        cols.push('m.metode_nama');
    }
    const row = (await q.select(cols).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(REQUEST_APPROVAL_MSG.REQUEST_HILANG);
    }

    const detail = (await knex.schema.hasTable('request_detail'))
        ? ((await knex('request_detail').where({ request_id: requestId }).first()) ?? null)
        : null;
    const lingkup = (await knex.schema.hasTable('request_lingkup'))
        ? await knex('request_lingkup')
              .where({ request_id: requestId })
              .orderBy('request_lingkup_urutan', 'asc')
              .select(
                  'request_lingkup_id',
                  'request_lingkup_nama',
                  'request_lingkup_uraian',
                  'request_lingkup_urutan',
              )
        : [];
    return { ...row, detail, lingkup };
}

/** Nama pemohon dari user pembuat instance approval. */
async function pemohonNama(knex: Knex, userId: unknown): Promise<string | null> {
    const id = String(userId ?? '').trim();
    if (id === '') {
        return null;
    }
    const user = (await knex('fw_users').where({ user_id: id }).first('nama')) as
        | { nama?: unknown }
        | undefined;
    return user?.nama ? String(user.nama) : null;
}

/** Daftar tugas approval PR milik user: filter, urut, paginasi + ringkasan personal. */
async function approvalList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const status = parseApprovalStatus(params.status ?? params.filter);
    const keyword = String(params.keyword ?? '').trim();
    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasNomor = await hasNomorColumn(knex);
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrg = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    const hasUnitId = await knex.schema.hasColumn('request', 'unit_id');
    const hasMetodeCol = await knex.schema.hasColumn('request', 'metode_id');
    const hasMetode = hasMetodeCol && (await knex.schema.hasTable(MD_TABLE.metode));
    const tahunSql = tahunExpr(hasTanggal);

    /** Query dasar: tugas milik user untuk instance tipe request. */
    const base = () => {
        let q = knex('approval_tugas as t')
            .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
            .joinRaw(
                'JOIN request r ON r.request_id::text = i.approval_instance_dokumen_id::text AND r.tenant_id = i.tenant_id',
            )
            .leftJoin('fw_users as u', 'u.user_id', 'i.created_by')
            .where({
                't.tenant_id': tenantId,
                't.approval_tugas_user_id': ctx.userId,
                'i.approval_instance_tipe_dokumen': REQUEST_TIPE_DOKUMEN,
            });
        if (hasOrg) {
            q = q.leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'r.organisasi_id');
        }
        if (hasMetode) {
            q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'r.metode_id');
        }
        return q;
    };

    const countRows = (await base()
        .groupBy('t.approval_tugas_status')
        .select('t.approval_tugas_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countRows) {
        statusCounts[String(r.approval_tugas_status)] = countNum(r);
    }
    const hpsRow = (await base()
        .where('t.approval_tugas_status', 'menunggu')
        .sum({ s: 'r.request_hps' })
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
    const metodeRows = hasMetode
        ? ((await base().whereNotNull('m.metode_id').distinct('m.metode_id', 'm.metode_nama')) as Record<
              string,
              unknown
          >[])
        : [];
    const metodeOptions = metodeRows
        .map((r) => ({
            metode_id: String(r.metode_id),
            metode_nama: String(r.metode_nama ?? ''),
        }))
        .sort((a, b) => a.metode_nama.localeCompare(b.metode_nama));

    let q = base();
    if (status === 'selesai') {
        q = q.whereIn('t.approval_tugas_status', ['disetujui', 'ditolak', 'dikembalikan']);
    } else if (status !== 'semua') {
        q = q.andWhere('t.approval_tugas_status', status);
    }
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
    const metodeFilter = String(params.metode_id ?? '').trim();
    if (metodeFilter !== '' && hasMetodeCol) {
        q = q.andWhere('r.metode_id', requireUuid(metodeFilter));
    }
    const kwCols = ['r.request_judul', ...(hasNomor ? ['r.request_nomor'] : [])];
    q = applyKeywordIlike(q, keyword, kwCols);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    let sort = resolveApprovalSort(params.sort_field, params.sort_order, hasMetode);
    if (sort?.column === 'org.organisasi_nama' && !hasOrg) {
        sort = null;
    }
    const selectCols: (string | Knex.Raw)[] = [
        't.approval_tugas_id',
        't.approval_tugas_urutan',
        't.approval_tugas_status',
        't.updated_at as diputuskan_pada',
        'i.approval_instance_id',
        'i.created_at as diajukan_pada',
        'r.request_id',
        'r.request_judul',
        'r.request_hps',
        'r.request_status',
        'r.request_deskripsi',
        knex.raw(`${tahunSql} as tahun`),
        'u.nama as pemohon_nama',
    ];
    if (hasNomor) selectCols.push('r.request_nomor');
    if (hasOrg) selectCols.push('org.organisasi_id', 'org.organisasi_nama as unit_nama');
    if (hasMetode) selectCols.push('m.metode_id', 'm.metode_nama');
    let ordered = q.clone().select(selectCols);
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

/** Detail PR + timeline untuk satu tugas milik user. */
async function approvalGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const tugasId = requireUuid(params.approval_tugas_id, REQUEST_APPROVAL_MSG.TUGAS_REQUIRED);
    const { tugas, instance } = await ownTugas(knex, tenantId, tugasId, ctx.userId);
    const requestId = String(instance.approval_instance_dokumen_id);
    const request = await loadRequest(knex, tenantId, requestId);
    request.pemohon_nama = await pemohonNama(knex, instance.created_by ?? request.created_by);
    return {
        tugas: {
            approval_tugas_id: String(tugas.approval_tugas_id),
            urutan: Number(tugas.approval_tugas_urutan),
            status: String(tugas.approval_tugas_status),
            catatan: tugas.approval_tugas_catatan ? String(tugas.approval_tugas_catatan) : null,
        },
        request,
        approval: await loadRequestApprovalTimeline(knex, tenantId, requestId),
        aktivitas: await loadRequestApprovalAktivitas(knex, tenantId, requestId),
        boleh_memutuskan: String(tugas.approval_tugas_status) === 'menunggu',
    };
}

/** Putuskan tugas (setuju / tolak / kembalikan) + sinkron status PR dalam satu transaksi. */
async function approvalDecide(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const tugasId = requireUuid(params.approval_tugas_id, REQUEST_APPROVAL_MSG.TUGAS_REQUIRED);
    const keputusan = parseKeputusan(params.keputusan);
    const catatan = parseCatatan(keputusan, params.catatan);

    let requestId = '';
    let finalStatus = '';
    try {
        await knex.transaction(async (trx) => {
            const { instance } = await ownTugas(trx, tenantId, tugasId, ctx.userId);
            requestId = String(instance.approval_instance_dokumen_id);
            await decideApproval(trx, ctx as unknown as EprocCtx, { tugasId, keputusan, catatan });
            const row = (await trx('request').where({ tenant_id: tenantId, request_id: requestId }).first()) as
                | Record<string, unknown>
                | undefined;
            if (!row) {
                throw errValidate(REQUEST_APPROVAL_MSG.REQUEST_HILANG);
            }
            const synced = await syncRequestApproval(trx, ctx as unknown as EprocCtx, tenantId, row, ctx.userId);
            finalStatus = String(synced.request_status);
        });
    } catch (err) {
        mapDecideError(err);
    }
    await audit(knex, ctx, tenantId, requestId, `approval_${keputusan}`, {
        keputusan,
        catatan,
        request_status: finalStatus,
    });
    return {
        result: { ok: true, request_id: requestId, request_status: finalStatus },
        message: decisionMessage(keputusan),
    };
}

/** Modul approval Purchase Request. */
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
