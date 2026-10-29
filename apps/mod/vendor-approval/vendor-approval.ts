import type { Knex } from 'knex';
import { decideApproval } from '../_shared/eprocApproval.js';
import { writeAudit } from '../_shared/eprocAudit.js';
import { requireUuid } from '../_shared/eprocMdHelpers.js';
import { loadVendorApprovalTimeline, syncVendorOnboarding, VENDOR_TIPE_DOKUMEN } from '../_shared/eprocVendorApproval.js';
import { resolveActorInstansiId } from '../_shared/eprocRequestWorkContext.js';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import { applyKeywordIlike, listResponse, parsePageLimit } from '../_shared/fwModuleHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    decisionMessage,
    mapDecideError,
    parseApprovalStatus,
    parseCatatan,
    parseKeputusan,
    resolveApprovalSort,
    VENDOR_APPROVAL_MSG,
} from './vendor-approval-helpers.js';

/** Context dispatcher modul (subset yang dipakai). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** `instansi_id` penempatan jabatan — selaras `workflow_*` / `vendor` (bukan `instansi.tenant_id`). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Params = {}): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params ?? {});
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Ambil angka count/sum Knex. */
function countNum(row: Record<string, unknown> | undefined, key = 'c'): number {
    return Number(row?.[key] ?? 0);
}

/** Pastikan tabel approval + vendor tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['approval_tugas', 'approval_instance', 'vendor']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(VENDOR_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Tulis jejak audit entitas vendor. */
async function audit(knex: Knex, ctx: Ctx, instansiId: string, id: string, action: string, after?: unknown): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, { tenantId: instansiId, entity: 'vendor', id, action, before: null, after: after ?? null, userId: ctx.userId });
}

/** Tugas milik user login untuk instance tipe vendor_onboarding (422 bila tidak ada / bukan milik). */
async function ownTugas(
    knex: Knex | Knex.Transaction,
    instansiId: string,
    tugasId: string,
    userId: string,
): Promise<{ tugas: Record<string, unknown>; instance: Record<string, unknown> }> {
    const tugas = (await knex('approval_tugas').where({ approval_tugas_id: tugasId, instansi_id: instansiId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!tugas) {
        throw errValidate(VENDOR_APPROVAL_MSG.NOT_FOUND);
    }
    if (String(tugas.approval_tugas_user_id) !== userId) {
        throw errValidate(VENDOR_APPROVAL_MSG.NOT_OWNER);
    }
    const instance = (await knex('approval_instance')
        .where({ approval_instance_id: tugas.approval_instance_id, instansi_id: instansiId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance || String(instance.approval_instance_tipe_dokumen) !== VENDOR_TIPE_DOKUMEN) {
        throw errValidate(VENDOR_APPROVAL_MSG.BUKAN_VENDOR);
    }
    return { tugas, instance };
}

/** Header penyedia + PIC utama, dokumen ringkas, dan alamat untuk tinjauan approver. */
async function loadVendor(knex: Knex | Knex.Transaction, instansiId: string, id: string): Promise<Record<string, unknown>> {
    const row = (await knex('vendor').where({ vendor_id: id, instansi_id: instansiId }).first()) as Record<string, unknown> | undefined;
    if (!row) {
        throw errValidate(VENDOR_APPROVAL_MSG.VENDOR_HILANG);
    }
    const pic = await knex('vendor_user as vu')
        .join('fw_users as u', 'u.user_id', 'vu.user_id')
        .where('vu.vendor_id', id)
        .orderByRaw('vu.vendor_user_utama DESC NULLS LAST')
        .select('u.nama', 'u.email', 'u.no_hp', 'vu.vendor_user_peran', 'vu.vendor_user_utama');
    const dokumen = (await knex.schema.hasTable('vendor_dokumen'))
        ? await knex('vendor_dokumen')
              .where({ vendor_id: id })
              .orderBy('created_at', 'desc')
              .select('vendor_dokumen_id', 'vendor_dokumen_kategori', 'vendor_dokumen_jenis', 'vendor_dokumen_nomor', 'vendor_dokumen_url', 'vendor_dokumen_berlaku_sampai')
        : [];
    const pengurus = (await knex.schema.hasTable('vendor_pengurus')) ? await knex('vendor_pengurus').where({ vendor_id: id }).orderBy('created_at', 'asc') : [];
    const bank = (await knex.schema.hasTable('vendor_bank')) ? await knex('vendor_bank').where({ vendor_id: id }).orderBy('created_at', 'asc') : [];
    return { ...row, pic, dokumen, pengurus, bank };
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

/** Daftar tugas approval onboarding penyedia milik user: filter, urut, paginasi + ringkasan personal. */
async function approvalList(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const instansiId = await instansiOf(knex, ctx, params);
    const { page, limit, offset } = parsePageLimit(params);
    const status = parseApprovalStatus(params.status ?? params.filter);
    const keyword = String(params.keyword ?? '').trim();

    /** Query dasar: tugas milik user untuk instance tipe vendor_onboarding. */
    const base = () =>
        knex('approval_tugas as t')
            .join('approval_instance as i', 'i.approval_instance_id', 't.approval_instance_id')
            .joinRaw('JOIN vendor p ON p.vendor_id::text = i.approval_instance_dokumen_id::text AND p.instansi_id = i.instansi_id')
            .leftJoin('fw_users as u', 'u.user_id', 'i.created_by')
            .where({
                't.instansi_id': instansiId,
                't.approval_tugas_user_id': ctx.userId,
                'i.approval_instance_tipe_dokumen': VENDOR_TIPE_DOKUMEN,
            });

    const countRows = (await base().groupBy('t.approval_tugas_status').select('t.approval_tugas_status').count({ c: '*' })) as Record<string, unknown>[];
    const statusCounts: Record<string, number> = {};
    for (const r of countRows) {
        statusCounts[String(r.approval_tugas_status)] = countNum(r);
    }
    const katRows = (await base().whereNotNull('p.vendor_kategori').select(knex.raw('DISTINCT unnest(p.vendor_kategori) AS kategori'))) as Record<string, unknown>[];
    const kategoriOptions = katRows.map((r) => String(r.kategori)).sort((a, b) => a.localeCompare(b));

    let q = base();
    if (status === 'selesai') {
        q = q.whereIn('t.approval_tugas_status', ['disetujui', 'ditolak', 'dikembalikan']);
    } else if (status !== 'semua') {
        q = q.andWhere('t.approval_tugas_status', status);
    }
    const kategori = String(params.kategori ?? '').trim();
    if (kategori !== '') {
        q = q.whereRaw('? = ANY(p.vendor_kategori)', [kategori]);
    }
    q = applyKeywordIlike(q, keyword, ['p.vendor_nama', 'p.vendor_npwp', 'p.vendor_kode']);

    const countRow = await q.clone().clearSelect().clearOrder().count({ c: '*' }).first();
    const total = countNum(countRow as Record<string, unknown> | undefined);

    const sort = resolveApprovalSort(params.sort_field, params.sort_order);
    let ordered = q.clone().select(
        't.approval_tugas_id',
        't.approval_tugas_urutan',
        't.approval_tugas_status',
        't.updated_at as diputuskan_pada',
        'i.approval_instance_id',
        'i.created_at as diajukan_pada',
        'p.vendor_id',
        'p.vendor_kode',
        'p.vendor_nama',
        'p.vendor_npwp',
        'p.vendor_tipe',
        'p.vendor_kategori',
        'p.vendor_status',
        'u.nama as pemohon_nama',
    );
    ordered = sort
        ? ordered.orderBy(sort.column, sort.dir).orderBy('t.approval_tugas_id', 'asc')
        : ordered.orderBy('i.created_at', 'desc');
    const rows = await ordered.limit(limit).offset(offset);

    return {
        ...listResponse(rows, total, page, limit),
        summary: {
            status_counts: statusCounts,
            kategori_options: kategoriOptions,
        },
    };
}

/** Detail penyedia + timeline untuk satu tugas milik user. */
async function approvalGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const instansiId = await instansiOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, VENDOR_APPROVAL_MSG.TUGAS_REQUIRED);
    const { tugas, instance } = await ownTugas(knex, instansiId, tugasId, ctx.userId);
    const vendorId = String(instance.approval_instance_dokumen_id);
    const vendor = await loadVendor(knex, instansiId, vendorId);
    vendor.pemohon_nama = await pemohonNama(knex, instance.created_by);
    const approval = await loadVendorApprovalTimeline(knex, instansiId, vendorId);
    return {
        tugas: {
            approval_tugas_id: String(tugas.approval_tugas_id),
            urutan: Number(tugas.approval_tugas_urutan),
            status: String(tugas.approval_tugas_status),
            catatan: tugas.approval_tugas_catatan ? String(tugas.approval_tugas_catatan) : null,
        },
        vendor,
        approval,
        boleh_memutuskan: String(tugas.approval_tugas_status) === 'menunggu',
    };
}

/** Putuskan tugas (setuju / tolak / kembalikan) + sinkron status penyedia dalam satu transaksi. */
async function approvalDecide(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const instansiId = await instansiOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, VENDOR_APPROVAL_MSG.TUGAS_REQUIRED);
    const keputusan = parseKeputusan(params.keputusan);
    const catatan = parseCatatan(keputusan, params.catatan);

    let vendorId = '';
    let finalStatus = '';
    try {
        await knex.transaction(async (trx) => {
            const { instance } = await ownTugas(trx, instansiId, tugasId, ctx.userId);
            vendorId = String(instance.approval_instance_dokumen_id);
            await decideApproval(trx, ctx as unknown as EprocCtx, { tugasId, keputusan, catatan });
            const row = (await trx('vendor').where({ instansi_id: instansiId, vendor_id: vendorId }).first()) as
                | Record<string, unknown>
                | undefined;
            if (!row) {
                throw errValidate(VENDOR_APPROVAL_MSG.VENDOR_HILANG);
            }
            const synced = await syncVendorOnboarding(trx, ctx as unknown as EprocCtx, instansiId, row, ctx.userId);
            finalStatus = String(synced.vendor_status);
        });
    } catch (err) {
        mapDecideError(err);
    }
    await audit(knex, ctx, instansiId, vendorId, `approval_${keputusan}`, { keputusan, catatan, vendor_status: finalStatus });
    return {
        result: { ok: true, vendor_id: vendorId, vendor_status: finalStatus },
        message: decisionMessage(keputusan),
    };
}

/** Modul approval onboarding penyedia. */
const vendorApprovalModule = {
    module_id: 'vendor-approval' as const,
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

export default vendorApprovalModule;
