import type { Knex } from 'knex';
import { approvalDecide, approvalGet } from '../_shared/eprocProcReqApprovalInbox.js';
import { loadProcReqJourneyAktivitas } from '../_shared/eprocProcReqApproval.js';
import {
    listUserJabatanForRequest,
    resolveActorInstansiId,
} from '../_shared/eprocRequestWorkContext.js';
import {
    dataList,
    procReqCancel,
    procReqDelete,
    procReqGet,
    procReqPublish,
    procReqSubmit,
} from '../_shared/eprocProcReqService.js';
import { repoList } from '../_shared/eprocPaketRepoService.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Kumpulkan request_id + label nomor dari item sumber. */
function collectRequestSources(detail: Record<string, unknown>): {
    ids: string[];
    labels: Map<string, string>;
} {
    const labels = new Map<string, string>();
    const items = Array.isArray(detail.items) ? detail.items : [];
    for (const it of items) {
        const sources = Array.isArray((it as { sources?: unknown[] }).sources)
            ? ((it as { sources: Record<string, unknown>[] }).sources)
            : [];
        for (const s of sources) {
            const id = String(s.request_id ?? '').trim();
            if (!id) continue;
            const nomor = String(s.request_nomor ?? '').trim() || id;
            if (!labels.has(id)) labels.set(id, nomor);
        }
    }
    return { ids: [...labels.keys()], labels };
}

/** Detail + riwayat perjalanan sejak PR. */
async function procReqGetWithJourney(knex: Knex, ctx: Ctx, params: Record<string, unknown>) {
    const detail = (await procReqGet(knex, ctx, params)) as Record<string, unknown>;
    const { ids, labels } = collectRequestSources(detail);
    const steps = Array.isArray((detail.approval as { steps?: unknown })?.steps)
        ? ((detail.approval as { steps: Parameters<typeof loadProcReqJourneyAktivitas>[4] }).steps)
        : [];
    const riwayat = await loadProcReqJourneyAktivitas(
        knex,
        await resolveActorInstansiId(knex, ctx.userId, params),
        String(detail.proc_req_id),
        ids,
        steps,
        labels,
    );
    return { ...detail, riwayat, request_sumber_ids: ids };
}

/** Handler profil baca paket pengadaan (ProcReq). */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}_${action}`;
    await ctx.authorize(ctx.moduleId, key);

    switch (key) {
        case 'user_jabatan_list':
            return listUserJabatanForRequest(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return dataList(knex, ctx);
        case 'proc_req_get':
            return procReqGetWithJourney(knex, ctx, params);
        case 'repo_list':
            return repoList(knex, ctx, params);
        case 'proc_req_submit':
            return procReqSubmit(knex, ctx, params);
        case 'proc_req_delete':
            return procReqDelete(knex, ctx, params);
        case 'proc_req_cancel':
            return procReqCancel(knex, ctx, params);
        case 'proc_req_publish':
            return procReqPublish(knex, ctx, params);
        case 'approval_get':
            return approvalGet(knex, ctx, params);
        case 'approval_decide':
            return approvalDecide(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
