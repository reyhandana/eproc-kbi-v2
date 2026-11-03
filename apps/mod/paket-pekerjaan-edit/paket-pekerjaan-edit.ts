import type { Knex } from 'knex';
import { applyDokumenUpload, applyGet, applyPaktaBasahUpload, applyPaktaPdf, applySubmit, type Ctx } from '../_shared/eprocPaketPekerjaan/service.js';

/** Handler wizard Apply paket (penyedia). */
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
        case 'apply.get':
            return applyGet(knex, ctx, params);
        case 'apply.dokumen_upload':
            return applyDokumenUpload(knex, ctx, params);
        case 'apply.pakta_pdf':
            return applyPaktaPdf(knex, ctx, params);
        case 'apply.pakta_basah_upload':
            return applyPaktaBasahUpload(knex, ctx, params);
        case 'apply.submit':
            return applySubmit(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

export default { handle };
