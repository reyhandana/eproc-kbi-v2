import type { Knex } from 'knex';
import { picklistInstansiForActor } from './eprocStruktur.js';
import { resolveTenantFromUserInstansi } from './eprocRequestWorkContext.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Pesan tenant dashboard bila instansi actor belum bisa diresolusi. */
export const DASHBOARD_INSTANSI_MSG = {
    TENANT: 'Instansi belum terpasang pada akun Anda. Hubungi administrator.',
} as const;

/** `instansi_id` actor dashboard dari payload atau `user_instansi` (filter data domain live). */
export async function dashboardTenantOf(
    knex: Knex,
    userId: string,
    params: Record<string, unknown>,
    message: string = DASHBOARD_INSTANSI_MSG.TENANT,
): Promise<string> {
    try {
        return await resolveTenantFromUserInstansi(knex, userId, params);
    } catch (e) {
        if (e && typeof e === 'object' && 'code' in e) {
            throw e;
        }
        throw errValidate(message);
    }
}

/** Picklist `user_instansi` untuk toolbar dashboard (isolasi modul — action modul sendiri). */
export async function dashboardInstansiPicklist(knex: Knex, userId: string) {
    return picklistInstansiForActor(knex, userId);
}
