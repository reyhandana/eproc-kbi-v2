import type { Knex } from 'knex';
import {
    helpdeskBalasanInsert,
    helpdeskGet,
    helpdeskLampiranUpload,
    helpdeskStatusUpdate,
    type HelpdeskCtx,
} from '../_shared/eprocHelpdeskService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = HelpdeskCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Detail tiket, balasan, dan perubahan status. */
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
        case 'tiket_get':
            return helpdeskGet(knex, ctx, params, 'view');
        case 'balasan_insert':
            return helpdeskBalasanInsert(knex, ctx, params);
        case 'status_update':
            return helpdeskStatusUpdate(knex, ctx, params);
        case 'lampiran_upload':
            return helpdeskLampiranUpload(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
