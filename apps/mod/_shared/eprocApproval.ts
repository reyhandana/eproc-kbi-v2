/**
 * Facade approval domain → Workflow Management Engine.
 * Menyimpan runtime di workflow_*; API tetap startApproval / decideApproval untuk adapter lama.
 */
import type { Knex } from 'knex';
import { resolveActorConfigTenantId } from './eprocRequestWorkContext.js';
import { withUserJabatanId, type EprocCtx } from './eprocTenant.js';
import {
    completeTask,
    getAvailableActions,
    listTasksForUser,
    mapInstanceStatusOut,
    mapLegacyKeputusan,
    maybeResumeAfterAdhocReview,
    startWorkflow,
} from './eprocWorkflowEngine.js';
import { WF_TABLE } from './eprocWorkflowTypes.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Keputusan approver pada satu tugas approval (termasuk verifikasi WME). */
export type ApprovalKeputusan = 'approve' | 'verify' | 'reject' | 'kembali';

/** Baris tugas approval untuk daftar pending user. */
export type ApprovalTugas = {
    approval_tugas_id: string;
    instansi_id: string;
    approval_instance_id: string;
    approval_tugas_urutan: number;
    approval_tugas_user_id: string;
    approval_tugas_status: string;
    approval_tugas_catatan: string | null;
    approval_tugas_kanal: string;
};

/** Parameter submit approval baru dari modul domain. */
export type StartApprovalParams = {
    tipeDokumen: string;
    dokumenId: string;
    snapshot: unknown;
    nilai?: number | null;
    /** Penempatan jabatan actor — tenant WME diisi dari organisasi/instansi jabatan. */
    user_jabatan_id?: string | null;
    /** Instansi instance yang sudah diketahui; mengalahkan resolusi jabatan. */
    instansi_id?: string | null;
};

/** Parameter keputusan approver pada satu tugas. */
export type DecideApprovalParams = {
    tugasId: string;
    keputusan: ApprovalKeputusan;
    catatan?: string | null;
    /** Opsi routing HYBRID (mis. alihkan ke Unit Anggaran). */
    next_routing?: { selected_option_id?: string | null } | null;
    /** Penempatan jabatan actor — tenant WME diisi dari organisasi/instansi jabatan. */
    user_jabatan_id?: string | null;
};

/** Parameter pembuatan tautan publik + OTP (tidak didukung di hard-cut WME). */
export type CreatePublicLinkParams = {
    approvalTugasId: string;
    ttlMinutes?: number;
    otpLength?: number;
};

/** Hasil createPublicLink. */
export type CreatePublicLinkResult = {
    token: string;
    otp: string;
    expires_at: string;
    public_path: string;
};

/** Parameter keputusan lewat tautan publik. */
export type VerifyPublicOtpParams = {
    token: string;
    otp: string;
    decision: ApprovalKeputusan;
    catatan?: string | null;
    actorLabel?: string | null;
};

/** Info non-sensitif tautan publik. */
export type PublicApprovalInfo = {
    token: string;
    expires_at: string;
    approval_tugas_urutan: number;
    approval_instance_tipe_dokumen: string;
    approval_instance_status: string;
    kanal: string;
};

/** Map tipe dokumen approval → workflow_key. */
export function workflowKeyForTipeDokumen(tipeDokumen: string): string {
    const t = String(tipeDokumen ?? '').trim();
    const map: Record<string, string> = {
        request: 'PURCHASE_REQUEST_APPROVAL',
        plan: 'PLAN_ITEM_APPROVAL',
        procurement_request: 'PROCUREMENT_REQUEST_APPROVAL',
        vendor_onboarding: 'VENDOR_ONBOARDING_VERIFICATION',
        vendor_compliance: 'VENDOR_COMPLIANCE_REVIEW',
        prinsip: 'PRINSIP_APPROVAL',
        anggaran: 'ANGGARAN_APPROVAL',
        bast: 'BAST_APPROVAL',
        negosiasi_ba: 'NEGOSIASI_BA_APPROVAL',
    };
    return map[t] ?? t.toUpperCase().replace(/[^A-Z0-9]+/g, '_') + '_APPROVAL';
}

/** Module/entity dari tipe dokumen. */
function businessRefFor(tipeDokumen: string, dokumenId: string): {
    module_key: string;
    entity_type: string;
    entity_id: string;
} {
    const t = String(tipeDokumen).trim();
    if (t === 'request') {
        return { module_key: 'PROCUREMENT', entity_type: 'PURCHASE_REQUEST', entity_id: dokumenId };
    }
    if (t === 'plan') {
        return { module_key: 'PROCUREMENT', entity_type: 'PLAN_ITEM', entity_id: dokumenId };
    }
    if (t === 'procurement_request') {
        return { module_key: 'PROCUREMENT', entity_type: 'PROCUREMENT_REQUEST', entity_id: dokumenId };
    }
    if (t === 'vendor_onboarding') {
        return { module_key: 'VENDOR_MANAGEMENT', entity_type: 'VENDOR_ONBOARDING', entity_id: dokumenId };
    }
    if (t === 'vendor_compliance') {
        return { module_key: 'VENDOR_MANAGEMENT', entity_type: 'VENDOR_COMPLIANCE', entity_id: dokumenId };
    }
    return { module_key: 'PROCUREMENT', entity_type: t.toUpperCase(), entity_id: dokumenId };
}

/** Mulai instance approval via WME. */
export async function startApproval(
    knex: Knex,
    ctx: EprocCtx,
    params: StartApprovalParams,
): Promise<{ approval_instance_id: string }> {
    const tipeDokumen = String(params.tipeDokumen ?? '').trim();
    if (!tipeDokumen) throw errValidate('Tipe dokumen wajib.');
    const dokumenId = String(params.dokumenId ?? '').trim();
    if (!dokumenId) throw errValidate('Dokumen wajib.');

    const snap =
        params.snapshot && typeof params.snapshot === 'object'
            ? (params.snapshot as Record<string, unknown>)
            : {};
    const context: Record<string, unknown> = {
        ...snap,
        amount: params.nilai ?? snap.amount ?? snap.request_hps ?? null,
        requester_id: ctx.userId,
        origin_unit_id: snap.origin_unit_id ?? snap.organisasi_id ?? null,
        actor_user_jabatan_id: params.user_jabatan_id ?? null,
    };

    const wfCtx = withUserJabatanId(ctx, params.user_jabatan_id);
    const result = await startWorkflow(knex, wfCtx, {
        workflow_key: workflowKeyForTipeDokumen(tipeDokumen),
        business_ref: businessRefFor(tipeDokumen, dokumenId),
        context,
        actor_id: ctx.userId,
        user_jabatan_id: params.user_jabatan_id,
        instansi_id: params.instansi_id,
        idempotency_key: `${tipeDokumen}:${dokumenId}:submit`,
        correlation_id: `${tipeDokumen}-${dokumenId}`,
    });

    // Simpan tautan pada request bila ada kolom.
    if (tipeDokumen === 'request' && (await knex.schema.hasColumn('request', 'workflow_instance_id'))) {
        await knex('request').where({ request_id: dokumenId }).update({
            workflow_instance_id: result.instance_id,
        });
    }

    return { approval_instance_id: result.instance_id };
}

/** Terapkan keputusan approver via WME. */
export async function decideApproval(
    knex: Knex,
    ctx: EprocCtx,
    params: DecideApprovalParams,
): Promise<void> {
    const tugasId = String(params.tugasId ?? '').trim();
    if (!tugasId) throw errValidate('Tugas wajib.');
    const wfCtx = withUserJabatanId(ctx, params.user_jabatan_id);
    const decision = mapLegacyKeputusan(params.keputusan);
    const selectedOpt = String(params.next_routing?.selected_option_id ?? '').trim();
    await completeTask(knex, wfCtx, {
        task_id: tugasId,
        decision,
        comment: params.catatan ?? null,
        actor_id: ctx.userId,
        user_jabatan_id: params.user_jabatan_id,
        next_routing: selectedOpt ? { selected_option_id: selectedOpt } : undefined,
    });
    const configTenantId = await resolveActorConfigTenantId(knex, ctx.userId, params.user_jabatan_id);
    await maybeResumeAfterAdhocReview(knex, configTenantId, tugasId);
}

/** Aksi + opsi routing yang tersedia untuk tugas (UI inbox). */
export async function availableActionsForTugas(
    knex: Knex,
    ctx: EprocCtx,
    tugasId: string,
): Promise<Awaited<ReturnType<typeof getAvailableActions>>> {
    return getAvailableActions(knex, ctx, tugasId);
}

/** Daftar tugas menunggu user login. */
export async function listPendingForUser(knex: Knex, ctx: EprocCtx): Promise<ApprovalTugas[]> {
    return listTasksForUser(knex, ctx);
}

/** Apakah aktor boleh memutuskan tugas (assignee atau delegasi WME). */
export async function canActOnTugas(
    knex: Knex,
    tenantId: string,
    assignedUserId: string,
    actorUserId: string,
): Promise<boolean> {
    if (assignedUserId === actorUserId) return true;
    if (!(await knex.schema.hasTable(WF_TABLE.delegations))) return false;
    const now = new Date();
    const row = await knex(WF_TABLE.delegations)
        .where({
            instansi_id: tenantId,
            from_user_id: assignedUserId,
            to_user_id: actorUserId,
            status: 'ACTIVE',
        })
        .where('start_at', '<=', now)
        .where('end_at', '>=', now)
        .first();
    return row != null;
}

/** Status instance untuk sync domain (kompatibel string lama). */
export async function getInstanceStatusForDocument(
    knex: Knex,
    tenantId: string,
    tipeDokumen: string,
    dokumenId: string,
): Promise<{ approval_instance_id: string; approval_instance_status: string } | null> {
    const ref = businessRefFor(tipeDokumen, dokumenId);
    const instance = (await knex(WF_TABLE.instances)
        .where({
            instansi_id: tenantId,
            workflow_key: workflowKeyForTipeDokumen(tipeDokumen),
            entity_type: ref.entity_type,
            entity_id: dokumenId,
        })
        .orderBy('started_at', 'desc')
        .first()) as Record<string, unknown> | undefined;
    if (!instance) return null;
    return {
        approval_instance_id: String(instance.id),
        approval_instance_status: mapInstanceStatusOut(String(instance.status), instance.outcome as string | null),
    };
}

/** Public OTP — dinonaktifkan pada hard-cut (pakai inbox in-app). */
export async function createPublicLink(
    _knex: Knex,
    _ctx: EprocCtx,
    _params: CreatePublicLinkParams,
): Promise<CreatePublicLinkResult> {
    throw errValidate('Persetujuan lewat tautan publik belum tersedia pada alur kerja baru.');
}

/** Info tautan publik — dinonaktifkan. */
export async function getPublicApprovalInfo(
    _knex: Knex,
    _token: string,
): Promise<PublicApprovalInfo> {
    throw errValidate('Tautan persetujuan publik tidak valid atau sudah tidak didukung.');
}

/** Verifikasi OTP publik — dinonaktifkan. */
export async function verifyPublicOtpAndDecide(
    _knex: Knex,
    _params: VerifyPublicOtpParams,
): Promise<void> {
    throw errValidate('Persetujuan lewat tautan publik belum tersedia pada alur kerja baru.');
}
