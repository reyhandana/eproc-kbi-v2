import type { Knex } from 'knex';
import {
    dataList,
    procReqCancel,
    procReqDelete,
    procReqGet,
    procReqList,
    procReqPublish,
    procReqSubmit,
    type Ctx,
} from '../_shared/eprocProcReqService.js';

/** Handler modul daftar + detail Procurement Request. */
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
        case 'data_list':
            return dataList(knex, ctx);
        case 'proc_req_list':
            return procReqList(knex, ctx, params);
        case 'proc_req_get':
            return procReqGet(knex, ctx, params);
        case 'proc_req_submit':
            return procReqSubmit(knex, ctx, params);
        case 'proc_req_delete':
            return procReqDelete(knex, ctx, params);
        case 'proc_req_cancel':
            return procReqCancel(knex, ctx, params);
        case 'proc_req_publish':
            return procReqPublish(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
