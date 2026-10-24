import type { Knex } from 'knex';
import { bastDecide, bastGet, type BastActorCtx } from '../_shared/eprocBastService.js';

/** Context dispatcher modul. */
type Ctx = BastActorCtx & {
    moduleId: string;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis profil BAST — baca dan keputusan; pengajuan tetap di daftar. */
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
        case 'bast_get':
            return bastGet(knex, ctx, params);
        case 'bast_approve':
            return bastDecide(knex, ctx, { ...params, decision: 'approve' });
        case 'bast_reject':
            return bastDecide(knex, ctx, { ...params, decision: 'reject' });
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
