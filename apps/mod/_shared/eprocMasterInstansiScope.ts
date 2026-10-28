import type { Knex } from 'knex';
import { resolveMasterDataInstansiId } from './eprocRequestWorkContext.js';
import { picklistInstansiForActor, STR_TABLE, trimStr, uuidOrNull } from './eprocStruktur.js';
import { errValidate } from './fwUserFacingErrors.js';

/** `instansi_id` aktif untuk modul master (payload atau `user_instansi`). */
export async function masterInstansiId(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<string> {
    return resolveMasterDataInstansiId(knex, userId, params);
}

/** Daftar `instansi_id` yang boleh diakses actor (toolbar / multi `user_instansi`). */
export async function masterInstansiIdList(
    knex: Knex,
    userId: string,
    params: Record<string, unknown> = {},
): Promise<string[]> {
    const prefer = uuidOrNull(params.instansi_id);
    const list = await picklistInstansiForActor(knex, userId);
    const ids = list.map((r) => trimStr(r.instansi_id)).filter((id) => id !== '');
    if (prefer) {
        if (ids.length === 0 || ids.includes(prefer)) {
            return [prefer];
        }
        throw errValidate('Instansi tidak termasuk akses Anda.');
    }
    if (ids.length > 0) {
        return ids;
    }
    return [await masterInstansiId(knex, userId, params)];
}

/** `tenant_id` konfigurasi untuk baris baru di tabel `instansi` (kolom metadata). */
export async function configTenantForInstansiRow(knex: Knex, instansiId: string): Promise<string> {
    const row = await knex(STR_TABLE.instansi).where({ instansi_id: instansiId }).first('tenant_id');
    const tid = trimStr(row?.tenant_id);
    if (!tid) {
        throw errValidate('Instansi tidak ditemukan.');
    }
    return tid;
}
