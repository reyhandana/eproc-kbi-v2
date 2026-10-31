/**
 * Handler modul vendor-dashboard — ringkasan halaman utama vendor setelah login (own-data).
 */

import type { Knex } from 'knex';
import { requireVendorActor } from '../_shared/eprocVendorHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getVendorHomeSummary } from './vendorDashboardService.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

const vendorDashboardModule = {
    /** Otorisasi lalu dispatch option/action dashboard vendor. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key !== 'data.list' && key !== 'stats.summary') {
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        }

        try {
            const link = await requireVendorActor(knex, ctx.userId);
            return await getVendorHomeSummary(knex, link.instansi_id, link.vendor_id, params ?? {}, {
                userId: ctx.userId,
                moduleId: ctx.moduleId,
            });
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422' || String(error.message || '').includes('dummy')) {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default vendorDashboardModule;
