import type { Knex } from 'knex';
import { userJabatanListForModule } from '../_shared/eprocRequestWorkContext.js';
import { inboxList, inboxTandaiBaca, inboxTandaiSemua, type InboxCtx } from './service.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = InboxCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler kotak masuk berita. */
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
            return userJabatanListForModule(knex, { userId: ctx.userId }, params);
        case 'data_list':
            return inboxList(knex, ctx, params);
        case 'inbox_baca':
            return inboxTandaiBaca(knex, ctx, params);
        case 'inbox_baca_semua':
            return inboxTandaiSemua(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
