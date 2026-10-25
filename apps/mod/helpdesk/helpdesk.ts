import type { Knex } from 'knex';
import { helpdeskExport, helpdeskListPengadaan, type HelpdeskCtx } from '../_shared/eprocHelpdeskService.js';

/** Konteks dispatcher dengan otorisasi wajib. */
type Ctx = HelpdeskCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Daftar tiket untuk tim pengadaan. */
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
            return helpdeskListPengadaan(knex, ctx, params);
        case 'tiket_export':
            return helpdeskExport(knex, ctx, params, 'pengadaan');
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

export default { handle };
