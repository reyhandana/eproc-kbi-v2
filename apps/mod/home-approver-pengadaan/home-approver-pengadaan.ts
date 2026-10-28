import type { Knex } from 'knex';
import {
    dashboardInstansiPicklist,
    dashboardTenantOf,
} from '../_shared/eprocDashboardInstansi.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';
import { withTenantId, type EprocCtx } from '../_shared/eprocTenant.js';
import { getApproverPengadaanHomeSummary } from './home-approver-pengadaanService.js';

/** Context dispatcher modul beranda approver pengadaan. */
type Ctx = {
    moduleId: string;
    userId: string;
    user: Record<string, unknown>;
    authorize: (moduleId: string, actionId: string) => Promise<void>;
};

/** Konteks beranda: tenant konfigurasi dari instansi aktif (bukan meta sesi / jabatan). */
async function resolveHomeCtx(
    knex: Knex,
    ctx: Ctx,
    params: Record<string, unknown>,
): Promise<EprocCtx> {
    const tenantId = await dashboardTenantOf(knex, ctx.userId, params);
    return withTenantId(ctx as unknown as EprocCtx, tenantId);
}

/** Definisi dispatcher beranda approver pengadaan. */
const homeApproverPengadaanModule = {
    /** Otorisasi lalu muat ringkasan review paket dan PR masuk se-instansi. */
    async handle(knex: Knex, ctx: Ctx, option: string, action: string, params: Record<string, unknown>) {
        const actionId = `${option}_${action}`;
        await ctx.authorize(ctx.moduleId, actionId);

        const key = `${option}.${action}`;
        const payload = params ?? {};
        if (key === 'picklist.user_instansi') {
            return dashboardInstansiPicklist(knex, ctx.userId);
        }
        if (key !== 'data.list' && key !== 'stats.summary') {
            throw new Error(`ERR_ACTION_404: ${actionId}`);
        }

        const workCtx = await resolveHomeCtx(knex, ctx, payload);

        try {
            return await getApproverPengadaanHomeSummary(knex, workCtx, payload);
        } catch (caught) {
            const error = caught as Error & { code?: string };
            if (error.code === 'ERR_VALIDATE_422' || String(error.message || '').includes('dummy')) {
                throw errValidate(error.message);
            }
            throw caught;
        }
    },
};

export default homeApproverPengadaanModule;
