import type { Knex } from 'knex';
import { resolveTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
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

/** tenant_id sesi. */
function tenantOf(ctx: Ctx): string {
    try {
        return resolveTenantId(ctx as unknown as EprocCtx);
    } catch {
        throw errValidate('Data sesi tidak ditemukan. Silakan login ulang.');
    }
}

const dashboardEksekutifModule = {
    /** Otorisasi lalu dispatch action baca. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);
        const key = `${option}.${action}`;
        const p = params ?? {};
        try {
            if (key === 'data.list') return getEksekutifOptions(knex, tenantOf(ctx), p);
            if (key === 'stats.summary') return getEksekutifSummary(knex, tenantOf(ctx), p);
            if (key === 'list.aktif') return getListAktif(knex, tenantOf(ctx), p);
            if (key === 'list.belum_kontrak') return getListBelumKontrak(knex, tenantOf(ctx), p);
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422') throw errValidate(error.message);
            throw caught;
        }
    },
};

export default dashboardEksekutifModule;
