import type { Knex } from 'knex';
import { pengumumanGet, type Ctx } from '../_shared/eprocPaketPekerjaan/service.js';

/** Handler detail pengumuman paket (penyedia). */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;
    await ctx.authorize(ctx.moduleId, `${option}_${action}`);
    switch (key) {
        case 'data.list':
            return { ok: true };
        case 'pengumuman.get':
            return pengumumanGet(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

export default { handle };
