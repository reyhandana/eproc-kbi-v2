import type { Knex } from 'knex';
import {
    dashboardInstansiPicklist,
    dashboardTenantOf,
} from '../_shared/eprocDashboardInstansi.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import {
    getEksekutifOptions,
    getEksekutifSummary,
    getListAktif,
    getListBelumKontrak,
} from './dashboardService.js';

type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Tenant konfigurasi dashboard (`instansi.instansi_id`) sampai join live memakai kolom itu. */
async function instansiOf(knex: Knex, ctx: Ctx, params: Record<string, unknown>): Promise<string> {
    return dashboardTenantOf(knex, ctx.userId, params, 'Data sesi tidak ditemukan. Silakan login ulang.');
}

const dashboardEksekutifModule = {
    /** Otorisasi lalu dispatch action baca. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const p = params ?? {};
        try {
            if (key === 'picklist.user_instansi') {
                return dashboardInstansiPicklist(knex, ctx.userId);
            }
            const tenantId = await instansiOf(knex, ctx, p);
            if (key === 'data.list') return getEksekutifOptions(knex, tenantId, p);
            if (key === 'stats.summary') return getEksekutifSummary(knex, tenantId, p);
            if (key === 'list.aktif') return getListAktif(knex, tenantId, p);
            if (key === 'list.belum_kontrak') return getListBelumKontrak(knex, tenantId, p);
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') throw errValidate(error.message);
            throw caught;
        }
    },
};

export default dashboardEksekutifModule;
