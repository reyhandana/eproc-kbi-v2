import type { Knex } from 'knex';
import type { EprocCtx } from '../_shared/eprocTenant.js';
import {
    dataList,
    emailGet,
    emailKirim,
    emailVendorAdd,
    picklistVendor,
} from './pengumuman-email-service.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Handler kirim undangan/email tahap Pengumuman. */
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
        case 'email_get':
            return emailGet(knex, ctx as EprocCtx, params);
        case 'email_vendor_add':
            return emailVendorAdd(knex, ctx as EprocCtx, params);
        case 'email_kirim':
            return emailKirim(knex, ctx as EprocCtx, params);
        case 'picklist_vendor':
            return picklistVendor(knex, ctx as EprocCtx, params);
        default:
            throw new Error(`ERR_ACTION_404: ${key}`);
    }
}

/** Ekspor default selaras FwNodeModule. */
export default { handle };
