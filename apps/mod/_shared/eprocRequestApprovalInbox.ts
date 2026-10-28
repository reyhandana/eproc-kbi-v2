import type { Knex } from 'knex';
import {
    availableActionsForTugas,
    decideApproval,
    workflowKeyForTipeDokumen,
} from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { MD_TABLE, requireUuid } from './eprocMdHelpers.js';
import {
    loadRequestApprovalAktivitas,
    loadRequestApprovalTimeline,
    REQUEST_TIPE_DOKUMEN,
    syncRequestApproval,
} from './eprocRequestApproval.js';
import { resolveActorInstansiId } from './eprocRequestWorkContext.js';
import { loadRequestLingkupTree } from './eprocRequestService.js';
import { mapInstanceStatusOut } from './eprocWorkflowEngine.js';
import { WF_TABLE } from './eprocWorkflowTypes.js';
import { STR_TABLE } from './eprocStruktur.js';
import { type EprocCtx, withUserJabatanId } from './eprocTenant.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher (subset) untuk get/decide approval PR. */
export type RequestApprovalInboxCtx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Parameter payload dispatcher. */
type Params = Record<string, unknown>;

/** Keputusan approver yang diterima engine (termasuk verifikasi WME). */
export const KEPUTUSAN = ['approve', 'verify', 'reject', 'kembali'] as const;

/** Keputusan approver. */
export type Keputusan = (typeof KEPUTUSAN)[number];

/** Pesan pengguna modul approval Purchase Request. */
export const REQUEST_APPROVAL_MSG = {
    TUGAS_REQUIRED: 'Tugas persetujuan belum dipilih.',
    NOT_FOUND: 'Tugas persetujuan tidak ditemukan.',
    NOT_OWNER: 'Tugas persetujuan ini bukan milik Anda.',
    KEPUTUSAN_INVALID: 'Keputusan persetujuan tidak valid.',
    CATATAN_WAJIB:
        'Catatan wajib diisi (minimal 3 karakter) untuk menolak atau mengembalikan Purchase Request.',
    SUDAH_DIPUTUSKAN: 'Tugas persetujuan ini sudah diputuskan.',
    LEVEL_SEBELUMNYA: 'Persetujuan pada level sebelumnya belum selesai.',
    BUKAN_REQUEST: 'Tugas ini bukan persetujuan Purchase Request.',
    REQUEST_HILANG: 'Purchase Request untuk tugas ini tidak ditemukan.',
    NOT_AVAILABLE: 'Data approval belum tersedia. Hubungi administrator.',
    ROUTE_REQUIRED: 'Pilih tujuan langkah berikutnya.',
} as const;

/** Keputusan valid atau 422. */
export function parseKeputusan(raw: unknown): Keputusan {
    const v = String(raw ?? '').trim().toLowerCase();
    if ((KEPUTUSAN as readonly string[]).includes(v)) {
        return v as Keputusan;
    }
    throw errValidate(REQUEST_APPROVAL_MSG.KEPUTUSAN_INVALID);
}

/** Catatan: wajib (≥ 3 karakter) untuk tolak/kembalikan; opsional untuk setuju/verifikasi. */
export function parseCatatan(keputusan: Keputusan, raw: unknown): string | null {
    const text = String(raw ?? '').trim();
    if (keputusan !== 'approve' && keputusan !== 'verify' && text.length < 3) {
        throw errValidate(REQUEST_APPROVAL_MSG.CATATAN_WAJIB);
    }
    return text === '' ? null : text.slice(0, 1000);
}

/** Opsi routing HYBRID dari payload (opsional). */
export function parseNextRouting(raw: unknown): { selected_option_id: string } | null {
    if (raw == null || typeof raw !== 'object') return null;
    const id = String((raw as { selected_option_id?: unknown }).selected_option_id ?? '').trim();
    if (!id) return null;
    return { selected_option_id: id.slice(0, 120) };
}

/** Ubah pesan teknis engine approval menjadi pesan pengguna. */
export function mapDecideError(err: unknown): never {
    const msg = String((err as { message?: string })?.message ?? err ?? '');
    if (msg.includes('bukan milik user') || msg.includes('bukan milik Anda')) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_OWNER);
    }
    if (msg.includes('sudah diputuskan') || msg.includes('tidak terbuka')) {
        throw errValidate(REQUEST_APPROVAL_MSG.SUDAH_DIPUTUSKAN);
    }
    if (msg.includes('level approval sebelumnya belum selesai')) {
        throw errValidate(REQUEST_APPROVAL_MSG.LEVEL_SEBELUMNYA);
    }
    if (msg.includes('tugas approval tidak ditemukan') || msg.includes('Tugas tidak ditemukan')) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_FOUND);
    }
    throw err;
}

/** Pesan sukses menurut keputusan. */
export function decisionMessage(keputusan: Keputusan): string {
    if (keputusan === 'approve') return 'Purchase Request disetujui.';
    if (keputusan === 'verify') return 'Purchase Request diverifikasi.';
    if (keputusan === 'reject') return 'Purchase Request ditolak.';
    return 'Purchase Request dikembalikan untuk revisi.';
}

/** Tahun PR: tanggal pengajuan, fallback tanggal dibuat. */
const REQUEST_TAHUN_SQL = 'EXTRACT(YEAR FROM COALESCE(r.request_tanggal, r.created_at))::int';

/** `instansi_id` penempatan jabatan — selaras kolom `workflow_*` (bukan `config_tenant_id`). */
async function instansiOf(
    knex: Knex,
    ctx: RequestApprovalInboxCtx,
    params: Params,
): Promise<string> {
    try {
        return await resolveActorInstansiId(knex, ctx.userId, params ?? {});
    } catch {
        throw errValidate('Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.');
    }
}

/** Ekspresi tahun; tanpa kolom tanggal pakai tahun created_at. */
function tahunExpr(hasTanggal: boolean): string {
    return hasTanggal ? REQUEST_TAHUN_SQL : 'EXTRACT(YEAR FROM r.created_at)::int';
}

/** Map status task WME + keputusan terakhir → label status inbox (selaras filter daftar). */
export function mapWmeTaskStatusUi(taskStatus: string, decision?: string | null): string {
    const s = String(taskStatus ?? '').trim().toUpperCase();
    const d = String(decision ?? '').trim().toUpperCase();
    if (s === 'OPEN' || s === 'CLAIMED') return 'menunggu';
    if (s === 'PENDING') return 'tertunda';
    if (s === 'COMPLETED') {
        if (d === 'REJECT') return 'ditolak';
        if (d === 'RETURN_FOR_REVISION') return 'dikembalikan';
        return 'disetujui';
    }
    if (s === 'SKIPPED') return 'dilewati';
    if (s === 'PAUSED') return 'paused';
    if (s === 'CANCELLED') return 'dibatalkan';
    return s.toLowerCase() || '—';
}

/** Pastikan tabel workflow + request tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of [WF_TABLE.tasks, WF_TABLE.instances, 'request']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(REQUEST_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Tulis jejak audit entitas request bila tabel tersedia (`instansiId` = `instansi.instansi_id`). */
async function audit(
    knex: Knex,
    ctx: RequestApprovalInboxCtx,
    instansiId: string,
    id: string,
    action: string,
    after?: unknown,
): Promise<void> {
    if (!(await knex.schema.hasTable('audit_log'))) {
        return;
    }
    await writeAudit(knex, {
        tenantId: instansiId,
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
    const raw = (await knex(WF_TABLE.tasks).where({ id: tugasId, instansi_id: tenantId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!raw) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_FOUND);
    }
    if (String(raw.assigned_user_id) !== userId) {
        throw errValidate(REQUEST_APPROVAL_MSG.NOT_OWNER);
    }
    const lastDecision = (await knex(WF_TABLE.decisions)
        .where({ task_id: raw.id })
        .orderBy('decided_at', 'desc')
        .first('decision')) as { decision?: unknown } | undefined;
    const instance = (await knex(WF_TABLE.instances)
        .where({ id: raw.instance_id, instansi_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance || String(instance.workflow_key) !== workflowKeyForTipeDokumen(REQUEST_TIPE_DOKUMEN)) {
        throw errValidate(REQUEST_APPROVAL_MSG.BUKAN_REQUEST);
    }
    const tugas = {
        ...raw,
        approval_tugas_id: raw.id,
        approval_tugas_user_id: raw.assigned_user_id,
        approval_tugas_status: mapWmeTaskStatusUi(String(raw.status), lastDecision?.decision as string | null),
        approval_instance_id: raw.instance_id,
        approval_tugas_urutan: raw.urutan,
        approval_tugas_catatan: raw.comment,
        approval_tugas_label: raw.label ?? null,
    };
    return {
        tugas,
        instance: {
            ...instance,
            approval_instance_id: instance.id,
            approval_instance_dokumen_id: instance.entity_id,
            approval_instance_tipe_dokumen: REQUEST_TIPE_DOKUMEN,
            approval_instance_status: mapInstanceStatusOut(
                String(instance.status),
                instance.outcome as string | null,
            ),
            created_by: instance.started_by,
        },
    };
}

/** Header PR + unit, metode, tahun, detail, dan lingkup ringkas. */
async function loadRequest(
    knex: Knex | Knex.Transaction,
    requestId: string,
): Promise<Record<string, unknown>> {
    const hasTanggal = await knex.schema.hasColumn('request', 'request_tanggal');
    const hasOrgCol = await knex.schema.hasColumn('request', 'organisasi_id');
    const hasOrg = hasOrgCol && (await knex.schema.hasTable(STR_TABLE.organisasi));
    const hasMetodeCol = await knex.schema.hasColumn('request', 'metode_id');
    const hasMetode = hasMetodeCol && (await knex.schema.hasTable(MD_TABLE.metode));

    let q = knex('request as r').where({ 'r.request_id': requestId });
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
    const lingkup = await loadRequestLingkupTree(knex, requestId);
    const dokumen =
        (await knex.schema.hasTable('request_dokumen'))
            ? await knex('request_dokumen').where({ request_id: requestId }).orderBy('created_at', 'desc')
            : [];
    return { ...row, detail, lingkup, dokumen };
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

/** Detail PR + timeline + aksi WME untuk satu tugas milik user. */
export async function approvalGet(
    knex: Knex,
    ctx: RequestApprovalInboxCtx,
    params: Params,
): Promise<Record<string, unknown>> {
    await assertSchema(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, REQUEST_APPROVAL_MSG.TUGAS_REQUIRED);
    const { tugas, instance } = await ownTugas(knex, tenantId, tugasId, ctx.userId);
    const requestId = String(instance.approval_instance_dokumen_id);
    const request = await loadRequest(knex, requestId);
    request.pemohon_nama = await pemohonNama(knex, instance.created_by ?? request.created_by);
    const boleh = String(tugas.approval_tugas_status) === 'menunggu';
    const available = boleh
        ? await availableActionsForTugas(
              knex,
              withUserJabatanId(ctx as unknown as EprocCtx, String(params.user_jabatan_id ?? '')),
              tugasId,
          )
        : {
              task_id: tugasId,
              actions: [],
              next_routing: { mode: 'AUTO', default_option_id: null, options: [] },
          };
    return {
        tugas: {
            approval_tugas_id: String(tugas.approval_tugas_id),
            urutan: Number(tugas.approval_tugas_urutan),
            status: String(tugas.approval_tugas_status),
            catatan: tugas.approval_tugas_catatan ? String(tugas.approval_tugas_catatan) : null,
            label: tugas.approval_tugas_label ? String(tugas.approval_tugas_label) : null,
        },
        request,
        approval: await loadRequestApprovalTimeline(knex, tenantId, requestId),
        aktivitas: await loadRequestApprovalAktivitas(
            knex,
            String(request.instansi_id ?? tenantId),
            requestId,
        ),
        boleh_memutuskan: boleh,
        available_actions: available.actions,
        next_routing: available.next_routing,
    };
}

/** Putuskan tugas (setuju / verifikasi / tolak / kembalikan) + sinkron status PR. */
export async function approvalDecide(
    knex: Knex,
    ctx: RequestApprovalInboxCtx,
    params: Params,
): Promise<{ result: Record<string, unknown>; message: string }> {
    await assertSchema(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, REQUEST_APPROVAL_MSG.TUGAS_REQUIRED);
    const keputusan = parseKeputusan(params.keputusan);
    const catatan = parseCatatan(keputusan, params.catatan);
    const nextRouting = parseNextRouting(params.next_routing);

    let requestId = '';
    let finalStatus = '';
    let auditInstansiId = '';
    try {
        await knex.transaction(async (trx) => {
            const { instance } = await ownTugas(trx, tenantId, tugasId, ctx.userId);
            requestId = String(instance.approval_instance_dokumen_id);
            await decideApproval(trx, ctx as unknown as EprocCtx, {
                tugasId,
                keputusan,
                catatan,
                next_routing: nextRouting,
                user_jabatan_id: String(params.user_jabatan_id ?? ''),
            });
            const row = (await trx('request').where({ request_id: requestId }).first()) as
                | Record<string, unknown>
                | undefined;
            if (!row) {
                throw errValidate(REQUEST_APPROVAL_MSG.REQUEST_HILANG);
            }
            auditInstansiId = String(row.instansi_id ?? '').trim();
            const synced = await syncRequestApproval(trx, ctx as unknown as EprocCtx, tenantId, row, ctx.userId);
            finalStatus = String(synced.request_status);
        });
    } catch (err) {
        mapDecideError(err);
    }
    if (auditInstansiId === '') {
        const hdr = (await knex('request').where({ request_id: requestId }).first('instansi_id')) as
            | { instansi_id?: unknown }
            | undefined;
        auditInstansiId = String(hdr?.instansi_id ?? '').trim();
    }
    await audit(knex, ctx, auditInstansiId, requestId, `approval_${keputusan}`, {
        keputusan,
        catatan,
        next_routing: nextRouting,
        request_status: finalStatus,
    });
    return {
        result: { ok: true, request_id: requestId, request_status: finalStatus },
        message: decisionMessage(keputusan),
    };
}
