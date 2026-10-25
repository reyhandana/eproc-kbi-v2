import type { Knex } from 'knex';
import {
    helpdeskGet,
    helpdeskInsert,
    helpdeskLampiranDelete,
    helpdeskLampiranUpload,
    helpdeskPicklist,
    helpdeskUpdate,
    type HelpdeskCtx,
} from '../_shared/eprocHelpdeskService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = HelpdeskCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Form ajuan dan ubah tiket penyedia. */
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
            return { ok: true };
        case 'picklist_form':
            return helpdeskPicklist(knex, ctx);
        case 'tiket_get':
            return helpdeskGet(knex, ctx, params, 'edit');
        case 'tiket_insert':
            return helpdeskInsert(knex, ctx, params);
        case 'tiket_update':
            return helpdeskUpdate(knex, ctx, params);
        case 'lampiran_upload':
            return helpdeskLampiranUpload(knex, ctx, params);
        case 'lampiran_delete':
            return helpdeskLampiranDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
