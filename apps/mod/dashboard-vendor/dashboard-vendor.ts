/**
 * Handler dashboard populasi penyedia (pengadaan). Bukan beranda akun vendor.
 */

import type { Knex } from 'knex';
import {
    dashboardInstansiPicklist,
    dashboardTenantOf,
} from '../_shared/eprocDashboardInstansi.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getPopulasiOptions, getPopulasiSummary, listPopulasiVendor } from './dashboardVendorService.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** `instansi_id` actor login (jabatan aktif / portal penyedia). */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    return dashboardTenantOf(knex, ctx.userId, params, 'Data sesi tidak ditemukan. Silakan login ulang.');
}

const dashboardVendorModule = {
    /** Otorisasi lalu agregat populasi pada tenant jabatan aktif. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const payload = params ?? {};
        try {
            if (key === 'picklist.user_instansi') {
                return dashboardInstansiPicklist(knex, ctx.userId);
            }
            if (key !== 'data.list' && key !== 'stats.summary' && key !== 'list.vendor') {
                throw new Error(`ERR_ACTION_404: ${actionId}`);
            }
            const tenantId = await instansiOf(knex, ctx, payload);
            if (key === 'data.list') return await getPopulasiOptions(knex, tenantId, payload);
            if (key === 'list.vendor') return await listPopulasiVendor(knex, tenantId, payload);
            return await getPopulasiSummary(knex, tenantId, payload);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422' || String(error.message || '').includes('demo')) {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default dashboardVendorModule;
