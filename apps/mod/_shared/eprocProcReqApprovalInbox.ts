import type { Knex } from 'knex';
import { decideApproval } from './eprocApproval.js';
import { writeAudit } from './eprocAudit.js';
import { requireUuid } from './eprocMdHelpers.js';
import {
    loadProcReqAktivitas,
    loadProcReqApprovalTimeline,
    syncProcReqApproval,
} from './eprocProcReqApproval.js';
import {
    decisionMessage,
    mapDecideError,
    parseCatatan,
    parseKeputusan,
    PROC_REQ_APPROVAL_MSG,
} from './eprocProcReqApprovalHelpers.js';
import { PROC_REQ_TIPE_DOKUMEN } from './eprocProcReqHelpers.js';
import { procReqGet, type Ctx as ProcReqCtx } from './eprocProcReqService.js';
import { resolveActorInstansiId } from './eprocRequestWorkContext.js';
import type { EprocCtx } from './eprocTenant.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Context dispatcher (subset). */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
};

/** Parameter payload. */
type Params = Record<string, unknown>;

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

/** Pastikan tabel approval + paket tersedia. */
async function assertSchema(knex: Knex): Promise<void> {
    for (const t of ['approval_tugas', 'approval_instance', 'paket']) {
        if (!(await knex.schema.hasTable(t))) {
            throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_AVAILABLE);
        }
    }
}

/** Tulis jejak audit entitas paket. */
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
        entity: 'paket',
        id,
        action,
        before: null,
        after: after ?? null,
        userId: ctx.userId,
    });
}

/** Tugas milik user login untuk instance tipe procurement_request. */
async function ownTugas(
    knex: Knex | Knex.Transaction,
    tenantId: string,
    tugasId: string,
    userId: string,
): Promise<{ tugas: Record<string, unknown>; instance: Record<string, unknown> }> {
    const tugas = (await knex('approval_tugas').where({ approval_tugas_id: tugasId, instansi_id: tenantId }).first()) as
        | Record<string, unknown>
        | undefined;
    if (!tugas) {
        throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_FOUND);
    }
    if (String(tugas.approval_tugas_user_id) !== userId) {
        throw errValidate(PROC_REQ_APPROVAL_MSG.NOT_OWNER);
    }
    const instance = (await knex('approval_instance')
        .where({ approval_instance_id: tugas.approval_instance_id, instansi_id: tenantId })
        .first()) as Record<string, unknown> | undefined;
    if (!instance || String(instance.approval_instance_tipe_dokumen) !== PROC_REQ_TIPE_DOKUMEN) {
        throw errValidate(PROC_REQ_APPROVAL_MSG.BUKAN_PROC_REQ);
    }
    return { tugas, instance };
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

/** Detail konteks tugas review (untuk tab Review di detail paket). */
export async function approvalGet(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await instansiOf(knex, ctx, params);
    const tugasId = requireUuid(params.approval_tugas_id, PROC_REQ_APPROVAL_MSG.TUGAS_REQUIRED);
    const { tugas, instance } = await ownTugas(knex, tenantId, tugasId, ctx.userId);
    const procReqId = String(instance.approval_instance_dokumen_id);
    const procReq = (await procReqGet(knex, ctx as unknown as ProcReqCtx, { proc_req_id: procReqId })) as Record<
        string,
        unknown
    >;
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

/** Putuskan tugas review (publish / koreksi / tolak) + sinkron status paket. */
export async function approvalDecide(knex: Knex, ctx: Ctx, params: Params) {
    await assertSchema(knex);
    const tenantId = await instansiOf(knex, ctx, params);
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
            const row = (await trx('paket').where({ paket_id: procReqId }).first()) as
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
    await audit(knex, ctx, tenantId, procReqId, `approval_${keputusan}`, {
        keputusan,
        catatan,
        proc_req_status: finalStatus,
    });
    return {
        result: { ok: true, proc_req_id: procReqId, proc_req_status: finalStatus },
        message: decisionMessage(keputusan),
    };
}
