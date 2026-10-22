import type { Knex } from 'knex';
import { aanwijzingBatal, berkasDelete, berkasUpload } from '../_shared/eprocAanwijzingService.js';
import { aanwijzingFormGet, aanwijzingFormSave, dataList } from './aanwijzing-edit-service.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler form setup tahap Aanwijzing. */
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
            return dataList();
        case 'aanwijzing_get':
            return aanwijzingFormGet(knex, ctx, params);
        case 'aanwijzing_save':
            return aanwijzingFormSave(knex, ctx, params);
        case 'aanwijzing_batal':
            return aanwijzingBatal(knex, ctx, params);
        case 'aanwijzing_berkas_upload':
            return berkasUpload(knex, ctx, { ...params, jenis: params.jenis ?? 'materi' });
        case 'aanwijzing_berkas_delete':
            return berkasDelete(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
