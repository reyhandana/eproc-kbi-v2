import type { Knex } from 'knex';
import { decideApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { MD_TABLE, requireUuid } from '../_shared/eprocMdHelpers.js';
import {
    loadPlanAktivitas,
    loadPlanApprovalTimeline,
    PLAN_TIPE_DOKUMEN,
    syncPlanItemApproval,
} from '../_shared/eprocPlanApproval.js';
import { type EprocCtx } from '../_shared/eprocTenant.js';
import {
    listUserJabatanForRequest,
    resolveActorConfigTenantId,
} from '../_shared/eprocRequestWorkContext.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    decisionMessage,
    mapDecideError,
    parseApprovalStatus,
    parseCatatan,
    parseKeputusan,
    resolveApprovalSort,
    PLAN_APPROVAL_MSG,
} from './plan-approval-helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** tenant_id konfigurasi dari jabatan aktif. */
async function tenantOf(knex: Knex, ctx: Ctx, params: Params = {}): Promise<string> {
    try {
        return await resolveActorConfigTenantId(
            knex,
            ctx.userId,
            params.user_jabatan_id != null ? String(params.user_jabatan_id) : null,
        );
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Ambil angka count Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel approval + paket tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['approval_tugas', 'approval_instance', 'plan_item', 'plan']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PLAN_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Tulis jejak audit bila tabel tersedia. */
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
        entity: 'plan_item',
        id,
        action,
        before: null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Tugas milik user login untuk instance tipe plan (422 bila tidak ada / bukan milik). */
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
        throw errValidate(PLAN_APPROVAL_MSG.NOT_FOUND);
    }
    if (String(tugas.approval_tugas_user_id) !== userId) {
        throw errValidate(PLAN_APPROVAL_MSG.NOT_OWNER);
    }
    const instance = (await knex('approval_instance')
        .where({ approval_instance_id: tugas.approval_instance_id, tenant_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance || String(instance.approval_instance_tipe_dokumen) !== PLAN_TIPE_DOKUMEN) {
        throw errValidate(PLAN_APPROVAL_MSG.BUKAN_PLAN);
    }
    return { tugas, instance };
}

/** Paket RUP (item + tahun + label jenis/metode) untuk satu instance. */
async function loadPaket(
    knex: Knex | Knex.Transaction,
    tenantId: string,
    itemId: string,
): Promise<Record<string, unknown>> {
    const hasJenis = await knex.schema.hasTable(MD_TABLE.jenisPengadaan);
    const hasMetode = await knex.schema.hasTable(MD_TABLE.metode);
    let q = knex('plan_item as ri')
        .join('plan as r', 'r.plan_id', 'ri.plan_id')
        .where({ 'ri.plan_item_id': itemId, 'ri.tenant_id': tenantId });
    const cols = ['ri.*', 'r.plan_tahun', 'r.plan_tipe'];
    if (hasJenis) {
        q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'ri.jenis_pengadaan_id');
        cols.push('jp.jenis_pengadaan_nama');
    }
    if (hasMetode) {
        q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'ri.metode_id');
        cols.push('m.metode_nama');
    }
    const row = (await q.select(cols).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(PLAN_APPROVAL_MSG.PAKET_HILANG);
    }
    return row;
}

/** Cache ada-tidaknya kolom plan_item_kode (skrip 130). */
let kodeColumnCache: boolean | null = null;

/** Apakah plan_item sudah punya kolom plan_item_kode. */
async function hasKodeColumn(knex: Knex): Promise<boolean> {
    if (kodeColumnCache === null) {
        kodeColumnCache = await knex.schema.hasColumn('plan_item', 'plan_item_kode');
    }
    return kodeColumnCache;
}

/** Daftar tugas approval plan milik user: filter, urut, paginasi + ringkasan personal. */
async function approvalList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    // `filter` = nama parameter lama; `status` = parameter baru.
    const status = parseApprovalStatus(params.status ?? params.filter);
    const keyword = String(params.keyword ?? '').trim();
    const hasJenis = await knex.schema.hasTable(MD_TABLE.jenisPengadaan);
    const hasMetode = await knex.schema.hasTable(MD_TABLE.metode);
    const hasKode = await hasKodeColumn(knex);

    /** Query dasar: tugas milik user untuk instance tipe plan (dipakai daftar + ringkasan). */
    const base = () => {
        let q = knex('approval_tugas as t')
            .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
            .joinRaw(
                'JOIN plan_item p ON p.plan_item_id::text = i.approval_instance_dokumen_id::text AND p.tenant_id = i.tenant_id',
            )
            .join('plan as r', 'r.plan_id', 'p.plan_id')
            .leftJoin('fw_users as u', 'u.user_id', 'i.created_by')
            .where({
                't.tenant_id': tenantId,
                't.approval_tugas_user_id': ctx.userId,
                'i.approval_instance_tipe_dokumen': PLAN_TIPE_DOKUMEN,
            });
        if (hasJenis) {
            q = q.leftJoin(`${MD_TABLE.jenisPengadaan} as jp`, 'jp.jenis_pengadaan_id', 'p.jenis_pengadaan_id');
        }
        if (hasMetode) {
            q = q.leftJoin(`${MD_TABLE.metode} as m`, 'm.metode_id', 'p.metode_id');
        }
        return q;
    };

    // ── Ringkasan personal (tanpa filter): hitungan per status tugas, total pagu menunggu, opsi filter ──
    const countRows = (await base()
        .groupBy('t.approval_tugas_status')
        .select('t.approval_tugas_status')
        .count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countRows) {
        statusCounts[String(r.approval_tugas_status)] = countNum(r);
    }
    const paguRow = (await base()
        .where('t.approval_tugas_status', 'menunggu')
        .sum({ s: 'p.plan_item_pagu' })
        .first()) as Record<string, unknown> | undefined;
    const optRows = (await base().distinct(
        'r.plan_tahun',
        'p.plan_item_unit',
        'p.jenis_pengadaan_id',
        ...(hasJenis ? ['jp.jenis_pengadaan_nama'] : []),
    )) as Record<string, unknown>[];
    const tahunOptions = [...new Set(optRows.map((r) => Number(r.plan_tahun)))].sort((a, b) => b - a);
    const unitOptions = [...new Set(optRows.map((r) => String(r.plan_item_unit ?? '').trim()).filter(Boolean))].sort();
    const jenisMap = new Map<string, string>();
    for (const r of optRows) {
        if (r.jenis_pengadaan_id) {
            jenisMap.set(String(r.jenis_pengadaan_id), String(r.jenis_pengadaan_nama ?? r.jenis_pengadaan_id));
        }
    }
    const jenisOptions = [...jenisMap.entries()].map(([id, nama]) => ({ id, nama })).sort((a, b) => a.nama.localeCompare(b.nama));

    // ── Daftar terfilter ──
    let q = base();
    if (status === 'selesai') {
        q = q.whereIn('t.approval_tugas_status', ['disetujui', 'ditolak', 'dikembalikan']);
    } else if (status !== 'semua') {
        q = q.andWhere('t.approval_tugas_status', status);
    }
    const tahunRaw = String(params.plan_tahun ?? '').trim();
    if (tahunRaw !== '') {
        q = q.andWhere('r.plan_tahun', Number(tahunRaw));
    }
    const unitFilter = String(params.unit ?? '').trim();
    if (unitFilter !== '') {
        q = q.andWhere('p.plan_item_unit', unitFilter);
    }
    const jenisFilter = String(params.jenis_pengadaan_id ?? '').trim();
    if (jenisFilter !== '') {
        q = q.andWhere('p.jenis_pengadaan_id', requireUuid(jenisFilter, PLAN_APPROVAL_MSG.NOT_FOUND));
    }
    q = applyKeywordIlike(q, keyword, ['p.plan_item_nama', 'p.plan_item_unit', ...(hasKode ? ['p.plan_item_kode'] : [])]);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveApprovalSort(params.sort_field, params.sort_order, hasJenis);
    const selectCols = [
        't.approval_tugas_id',
        't.approval_tugas_urutan',
        't.approval_tugas_status',
        't.updated_at as diputuskan_pada',
        'i.approval_instance_id',
        'i.created_at as diajukan_pada',
        'p.plan_item_id',
        'p.plan_item_nama',
        'p.plan_item_unit',
        'p.plan_item_uraian',
        'p.plan_item_pagu',
        'p.plan_item_saldo',
        'p.plan_item_status',
        'r.plan_tahun',
        'u.nama as pemohon_nama',
    ];
    if (hasKode) selectCols.push('p.plan_item_kode');
    if (hasJenis) selectCols.push('jp.jenis_pengadaan_nama');
    if (hasMetode) selectCols.push('m.metode_nama');
    let ordered = q.clone().select(selectCols);
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('t.approval_tugas_id', 'asc')
        : ordered.orderBy('i.created_at', 'desc');
    const rows = await ordered.limit(limit).offset(offset);

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            pagu_menunggu: Number(paguRow?.s ?? 0),
            tahun_options: tahunOptions,
            unit_options: unitOptions,
            jenis_options: jenisOptions,
        },
    };
}

/** Detail paket + timeline untuk satu tugas milik user. */
async function approvalGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, PLAN_APPROVAL_MSG.TUGAS_REQUIRED);
    const { tugas, instance } = await ownTugas(knex, tenantId, tugasId, ctx.userId);
    const itemId = String(instance.approval_instance_dokumen_id);
    const paket = await loadPaket(knex, tenantId, itemId);
    return {
        tugas: {
            approval_tugas_id: String(tugas.approval_tugas_id),
            urutan: Number(tugas.approval_tugas_urutan),
            status: String(tugas.approval_tugas_status),
            catatan: tugas.approval_tugas_catatan ? String(tugas.approval_tugas_catatan) : null,
        },
        paket,
        approval: await loadPlanApprovalTimeline(knex, tenantId, itemId),
        aktivitas: await loadPlanAktivitas(knex, tenantId, itemId),
        boleh_memutuskan: String(tugas.approval_tugas_status) === 'menunggu',
    };
}

/** Putuskan tugas (setuju / tolak / kembalikan) + sinkron status paket dalam satu transaksi. */
async function approvalDecide(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await tenantOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, PLAN_APPROVAL_MSG.TUGAS_REQUIRED);
    const keputusan = parseKeputusan(params.keputusan);
    const catatan = parseCatatan(keputusan, params.catatan);

    let itemId = '';
    let finalStatus = '';
    try {
        await knex.transaction(async (trx) => {
            const { instance } = await ownTugas(trx, tenantId, tugasId, ctx.userId);
            itemId = String(instance.approval_instance_dokumen_id);
            await decideApproval(trx, ctx as unknown as EprocCtx, { tugasId, keputusan, catatan });
            // Instance terminal → paket langsung ikut berubah (approved_by = approver ini).
            const row = await loadPaket(trx, tenantId, itemId);
            const synced = await syncPlanItemApproval(trx, ctx as unknown as EprocCtx, tenantId, row, ctx.userId);
            finalStatus = String(synced.plan_item_status);
        });
    } catch (err) {
        mapDecideError(err);
    }
    await audit(knex, ctx, tenantId, itemId, `approval_${keputusan}`, { keputusan, catatan, plan_item_status: finalStatus });
    return {
        result: { ok: true, plan_item_id: itemId, plan_item_status: finalStatus },
        message: decisionMessage(keputusan),
    };
}

/** Modul approval paket RUP. */
const planApprovalModule = {
    module_id: 'plan-approval' as const,
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Params) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;

        switch (key) {
            case 'user_jabatan.list':
                return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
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

export default planApprovalModule;
