import type { Knex } from 'knex';
import { amendmentApprove, amendmentList, amendmentSubmit } from '../_shared/eprocContractAmendmentService.js';
import {
    contractActivate,
    contractGet,
    contractList,
    contractUnitPicklist,
    documentList,
    documentUpsert,
    contractUpdateMeta,
    contractVendorPicklist,
    dataList,
    type Ctx,
} from '../_shared/eprocContractService.js';

/** Handler tipis modul hub pelaksanaan kontrak. */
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
            return dataList(knex, ctx, params);
        case 'contract_list':
            return contractList(knex, ctx, params);
        case 'contract_get':
            return contractGet(knex, ctx, params);
        case 'contract_activate':
            return contractActivate(knex, ctx, params);
        case 'contract_update_meta':
            return contractUpdateMeta(knex, ctx, params);
        case 'contract_vendor_picklist':
            return contractVendorPicklist(knex, ctx, params);
        case 'contract_unit_picklist':
            return contractUnitPicklist(knex, ctx, params);
        case 'document_list':
            return documentList(knex, ctx, params);
        case 'document_upsert':
            return documentUpsert(knex, ctx, params);
        case 'amendment_list':
            return amendmentList(knex, ctx, params);
        case 'amendment_submit':
            return amendmentSubmit(knex, ctx, params);
        case 'amendment_approve':
            return amendmentApprove(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
