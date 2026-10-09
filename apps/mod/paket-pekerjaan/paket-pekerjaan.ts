import type { Knex } from 'knex';
import { applyDokumenUpload, applyGet, applySubmit, dataList, pengumumanGet, pengumumanList, sayaGet, sayaList, type Ctx } from './service.js';

/** Handler modul Paket Pekerjaan (penyedia): pengumuman tender, Apply, dan Paket Saya. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;
    // RBAC wajib di setiap action (action_id = option_action).
    await ctx.authorize(ctx.moduleId, `${option}_${action}`);
    switch (key) {
        case 'data.list':
            return dataList(knex, ctx, params);
        case 'pengumuman.list':
            return pengumumanList(knex, ctx, params);
        case 'pengumuman.get':
            return pengumumanGet(knex, ctx, params);
        case 'apply.get':
            return applyGet(knex, ctx, params);
        case 'apply.dokumen_upload':
            return applyDokumenUpload(knex, ctx, params);
        case 'apply.submit':
            return applySubmit(knex, ctx, params);
        case 'saya.list':
            return sayaList(knex, ctx, params);
        case 'saya.get':
            return sayaGet(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
