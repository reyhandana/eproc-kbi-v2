import type { Knex } from 'knex';
import { tahapAct, tahapGet, tahapList } from '../_shared/eprocPaketPekerjaan/tahap-service.js';
import { applyDokumenUpload, applyGet, applyPaktaBasahUpload, applyPaktaPdf, applySubmit, dataList, pengumumanGet, pengumumanList, sayaGet, sayaList, type Ctx } from '../_shared/eprocPaketPekerjaan/service.js';

/** Handler modul Paket Pekerjaan (penyedia): pengumuman tender, Apply, dan Paket Saya. */
export async function handle(
    knex: Knex,
    ctx: Ctx,
    option: string,
    action: string,
    params: Record<string, unknown> = {},
): Promise<unknown> {
    const key = `${option}.${action}`;
    // RBAC wajib di setiap action (action_id = option_action); tahap.get/act dicek granular per kode tahap di dalam tahap-service.
    if (!(option === 'tahap' && (action === 'get' || action === 'act'))) {
        await ctx.authorize(ctx.moduleId, `${option}_${action}`);
    }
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
        case 'apply.pakta_pdf':
            return applyPaktaPdf(knex, ctx, params);
        case 'apply.pakta_basah_upload':
            return applyPaktaBasahUpload(knex, ctx, params);
        case 'apply.submit':
            return applySubmit(knex, ctx, params);
        case 'saya.list':
            return sayaList(knex, ctx, params);
        case 'saya.get':
            return sayaGet(knex, ctx, params);
        case 'tahap.list':
            return tahapList(knex, ctx, params);
        case 'tahap.get':
            return tahapGet(knex, ctx, params);
        case 'tahap.act':
            return tahapAct(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${option}_${action}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
