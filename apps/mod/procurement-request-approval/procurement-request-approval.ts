import type { Knex } from 'knex';
import { decideApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE, requireUuid } from '../_shared/eprocMdHelpers.js';
import {
    loadProcReqAktivitas,
    loadProcReqApprovalTimeline,
    syncProcReqApproval,
} from '../_shared/eprocProcReqApproval.js';
import { PROC_REQ_TIPE_DOKUMEN } from '../_shared/eprocProcReqHelpers.js';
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
    PROC_REQ_APPROVAL_MSG,
} from './procurement-request-approval-helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** Tahun anggaran ProcReq (fallback tahun dibuat). */
const TAHUN_SQL = 'COALESCE(p.tahun_anggaran, EXTRACT(YEAR FROM p.created_at)::int)';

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

/** Pastikan tabel approval + proc_req tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['approval_tugas', 'approval_instance', 'proc_req']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Tulis jejak audit entitas proc_req. */
async function audit(knex: Knex, ctx: Ctx, tenantId: string, id: string, action: string, after?: unknown): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, { tenantId, entity: 'proc_req', id, action, before: null, after: after ?? null, userId: ctx.userId });
}

/** Tugas milik user login untuk instance tipe procurement_request (422 bila tidak ada / bukan milik). */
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
        throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_FOUND);
    }
    if (String(tugas.approval_tugas_user_id) !== userId) {
        throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_OWNER);
    }
    const instance = (await knex('approval_instance')
        .where({ approval_instance_id: tugas.approval_instance_id, tenant_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance || String(instance.approval_instance_tipe_dokumen) !== PROC_REQ_TIPE_DOKUMEN) {
        throw errValidate(PROC_REQ_APPROVAL_MSG.BUKAN_PROC_REQ);
    }
    return { tugas, instance };
}

/** Header ProcReq + unit, metode, item (ringkas), tahap, persyaratan, dan sumber untuk tinjauan approver. */
async function loadProcReq(knex: Knex | Knex.Transaction, tenantId: string, id: string): Promise<Record<string, unknown>> {
    const row = (await knex('proc_req as p')
        .leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id')
        .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
        .leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'p.jenis_pengadaan_id')
        .where({ 'p.proc_req_id': id, 'p.tenant_id': tenantId })
        .select(
            'p.*',
            'org.organisasi_nama as unit_nama',
            'm.metode_nama',
            'jp.jenis_pengadaan_nama',
            knex.raw(`${TAHUN_SQL} AS tahun`),
        )
        .first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(PROC_REQ_APPROVAL_MSG.PROC_REQ_HILANG);
    }
    const items = await knex('proc_req_item').where({ proc_req_id: id }).orderBy('urutan', 'asc');
    const sumber = await knex('proc_req_item_source as s')
        .join('proc_req_item as i', 'i.proc_req_item_id', 's.proc_req_item_id')
        .leftJoin('request_lingkup_item as li', 'li.request_lingkup_item_id', 's.request_lingkup_item_id')
        .leftJoin('request_lingkup as l', 'l.request_lingkup_id', 'li.request_lingkup_id')
        .leftJoin('request as r', 'r.request_id', 'l.request_id')
        .leftJoin('plan_item as pi', 'pi.plan_item_id', 's.plan_item_id')
        .where('i.proc_req_id', id)
        .select('s.proc_req_item_id', 's.qty_alokasi', 'r.request_id', 'r.request_nomor', 'r.request_judul', 'pi.plan_item_kode', 'pi.plan_item_nama');
    const tahap = await knex('proc_req_tahap as t')
        .leftJoin(`${MD_TABLE.tahap} as mt`, 'mt.tahap_id', 't.tahap_id')
        .where('t.proc_req_id', id)
        .orderBy('t.urutan', 'asc')
        .select('t.*', 'mt.tahap_nama');
    const persyaratan = await knex('proc_req_persyaratan').where({ proc_req_id: id }).orderBy('urutan', 'asc');
    const dokumen = await knex('proc_req_dokumen').where({ proc_req_id: id }).orderBy('created_at', 'asc');
    const tim = await knex('proc_req_tim as t')
        .leftJoin('fw_users as u', 'u.user_id', 't.user_id')
        .where('t.proc_req_id', id)
        .select('t.*', 'u.nama', 'u.username');
    const vendors = await knex('proc_req_vendor as v')
        .leftJoin('vendor as vd', 'vd.vendor_id', 'v.vendor_id')
        .where('v.proc_req_id', id)
        .select('v.*', 'vd.vendor_nama', 'vd.vendor_npwp');
    return {
        ...row,
        items: items.map((it) => ({
            ...it,
            sources: (sumber as Record<string, unknown>[]).filter((s) => String(s.proc_req_item_id) === String((it as Record<string, unknown>).proc_req_item_id)),
        })),
        tahap,
        persyaratan,
        dokumen,
        tim,
        vendors,
    };
}

/** Nama pemohon dari user pembuat instance approval. */
async function pemohonNama(knex: Knex, userId: unknown): Promise<string | null> {
    const id = String(userId ?? '').trim();
    if (id === '') {
        return null;
    }
    const user = (await knex('fw_users').where({ user_id: id }).first('nama')) as { nama?: unknown } | undefined;
    return user?.nama ? String(user.nama) : null;
}

/** Daftar tugas approval ProcReq milik user: filter, urut, paginasi + ringkasan personal. */
async function approvalList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const { page, limit, offset } = parsePageLimit(params);
    const status = parseApprovalStatus(params.status ?? params.filter);
    const keyword = String(params.keyword ?? '').trim();

    /** Query dasar: tugas milik user untuk instance tipe procurement_request. */
    const base = () =>
        knex('approval_tugas as t')
            .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
            .joinRaw('JOIN proc_req p ON p.proc_req_id::text = i.approval_instance_dokumen_id::text AND p.tenant_id = i.tenant_id')
            .leftJoin('fw_users as u', 'u.user_id', 'i.created_by')
            .leftJoin(`${STR_TABLE.organisasi} as org`, 'org.organisasi_id', 'p.organisasi_id')
            .leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id')
            .where({
                't.tenant_id': tenantId,
                't.approval_tugas_user_id': ctx.userId,
                'i.approval_instance_tipe_dokumen': PROC_REQ_TIPE_DOKUMEN,
            });

    const countRows = (await base().groupBy('t.approval_tugas_status').select('t.approval_tugas_status').count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countRows) {
        statusCounts[String(r.approval_tugas_status)] = countNum(r);
    }
    const hpsRow = (await base().where('t.approval_tugas_status', 'menunggu').sum({ s: 'p.hps' }).first()) as Record<string, unknown> | undefined;
    const tahunRows = (await base().distinct(knex.raw(`${TAHUN_SQL} as tahun`))) as Record<string, unknown>[];
    const tahunOptions = [...new Set(tahunRows.map((r) => Number(r.tahun)).filter((n) => Number.isFinite(n)))].sort((a, b) => b - a);
    const unitRows = (await base().whereNotNull('org.organisasi_id').distinct('org.organisasi_id', 'org.organisasi_nama')) as Record<string, unknown>[];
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
    q = applyKeywordIlike(q, keyword, ['p.proc_req_judul', 'p.proc_req_nomor']);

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
        'p.proc_req_id',
        'p.proc_req_nomor',
        'p.proc_req_judul',
        'p.proc_req_pola',
        'p.proc_req_status',
        'p.hps',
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

/** Detail ProcReq + timeline untuk satu tugas milik user. */
async function approvalGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const tugasId = requireUuid(params.approval_tugas_id, PROC_REQ_APPROVAL_MSG.TUGAS_REQUIRED);
    const { tugas, instance } = await ownTugas(knex, tenantId, tugasId, ctx.userId);
    const procReqId = String(instance.approval_instance_dokumen_id);
    const procReq = await loadProcReq(knex, tenantId, procReqId);
    procReq.pemohon_nama = await pemohonNama(knex, instance.created_by ?? procReq.created_by);
    const approval = await loadProcReqApprovalTimeline(knex, tenantId, procReqId);
    return {
        tugas: {
            approval_tugas_id: String(tugas.approval_tugas_id),
            urutan: Number(tugas.approval_tugas_urutan),
            status: String(tugas.approval_tugas_status),
            catatan: tugas.approval_tugas_catatan ? String(tugas.approval_tugas_catatan) : null,
        },
        proc_req: procReq,
        approval,
        aktivitas: await loadProcReqAktivitas(knex, tenantId, procReqId, approval.steps),
        boleh_memutuskan: String(tugas.approval_tugas_status) === 'menunggu',
    };
}

/** Putuskan tugas (setuju / tolak / kembalikan) + sinkron status ProcReq dalam satu transaksi. */
async function approvalDecide(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = tenantOf(ctx);
    const tugasId = requireUuid(params.approval_tugas_id, PROC_REQ_APPROVAL_MSG.TUGAS_REQUIRED);
    const keputusan = parseKeputusan(params.keputusan);
    const catatan = parseCatatan(keputusan, params.catatan);

    let procReqId = '';
    let finalStatus = '';
    try {
        await knex.transaction(async (trx) => {
            const { instance } = await ownTugas(trx, tenantId, tugasId, ctx.userId);
            procReqId = String(instance.approval_instance_dokumen_id);
            await decideApproval(trx, ctx as unknown as EprocCtx, { tugasId, keputusan, catatan });
            const row = (await trx('proc_req').where({ tenant_id: tenantId, proc_req_id: procReqId }).first()) as
                | Record<string, unknown>
                | undefined;
            if (!row) {
                throw errValidate(PROC_REQ_APPROVAL_MSG.PROC_REQ_HILANG);
            }
            const synced = await syncProcReqApproval(trx, ctx as unknown as EprocCtx, tenantId, row, ctx.userId);
            finalStatus = String(synced.proc_req_status);
        });
    } catch (err) {
        mapDecideError(err);
    }
    await audit(knex, ctx, tenantId, procReqId, `approval_${keputusan}`, { keputusan, catatan, proc_req_status: finalStatus });
    return {
        result: { ok: true, proc_req_id: procReqId, proc_req_status: finalStatus },
        message: decisionMessage(keputusan),
    };
}

/** Modul approval Procurement Request. */
const procurementRequestApprovalModule = {
    module_id: 'procurement-request-approval' as const,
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

export default procurementRequestApprovalModule;
