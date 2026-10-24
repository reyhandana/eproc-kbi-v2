import type { Knex } from 'knex';
import {
    dataList,
    invoiceDecide,
    invoiceSubmit,
    paymentList,
    paymentSync,
    requirementUpsert,
    termList,
    termUpsert,
    type PaymentCtx,
} from '../_shared/eprocContractPaymentService.js';

/** Context dispatcher modul. */
type Ctx = PaymentCtx & {
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler tipis modul termin dan pembayaran. */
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
            return dataList(knex, ctx);
        case 'term_list':
            return termList(knex, ctx, params);
        case 'term_upsert':
            return termUpsert(knex, ctx, params);
        case 'requirement_upsert':
            return requirementUpsert(knex, ctx, params);
        case 'invoice_submit':
            return invoiceSubmit(knex, ctx, params);
        case 'invoice_decide':
            return invoiceDecide(knex, ctx, params);
        case 'payment_sync':
            return paymentSync(knex, ctx, params);
        case 'payment_list':
            return paymentList(knex, ctx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
