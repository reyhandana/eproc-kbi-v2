import type { Knex } from 'knex';
import {
    createFwNotifikasi,
    type CreateFwNotifikasiParams,
} from './fwNotifikasiHelper.js';

/** Wrapper notifikasi FW — reuse insert fw_notifikasi + realtime publish. */
export async function eprocNotify(
    knex: Knex,
    params: CreateFwNotifikasiParams,
): Promise<Record<string, unknown>> {
    return createFwNotifikasi(knex, params);
}
