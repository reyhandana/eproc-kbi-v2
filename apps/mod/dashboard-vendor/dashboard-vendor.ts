/**
 * Handler modul dashboard-vendor — ringkasan halaman utama vendor setelah login (own-data).
 */

import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { resolveVendorId } from '../_shared/eprocVendorHelpers.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { getDashboardVendorSummary } from './dashboardVendorService.js';

/** Context dispatcher modul. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

const dashboardVendorModule = {
    /** Otorisasi lalu dispatch option/action dashboard vendor. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        if (key !== 'data.list' && key !== 'stats.summary') {
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        }

        let tenantId: string;
        try {
            tenantId = resolveTenantId(ctx as unknown as EprocCtx);
        } catch {
            throw errValidate('Data sesi tenant tidak ditemukan. Silakan login ulang.');
        }

        try {
            // Dashboard ini hanya menampilkan data milik vendor yang sedang login.
            const vendorId = await resolveVendorId(knex, ctx.userId);
            return await getDashboardVendorSummary(knex, tenantId, vendorId, params ?? {});
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422' || String(error.message || '').includes('dummy')) {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default dashboardVendorModule;
