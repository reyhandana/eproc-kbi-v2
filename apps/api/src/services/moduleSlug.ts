import type { Knex } from 'knex';

/**
 * Resolve segmen path dispatcher → module_id kanonik.
 * Menerima slug (utama) atau module_id (fallback kompatibilitas).
 * Jika kolom `slug` belum ada (skrip belum dijalankan), fallback ke module_id saja.
 */
export async function resolveModuleIdFromPathParam(
    knex: Knex,
    pathParam: string,
): Promise<string | null> {
    const raw = String(pathParam ?? '').trim();
    if (raw === '') {
        return null;
    }

    try {
        /** Cocokkan slug atau module_id dalam satu query. */
        const row = await knex('fw_modules')
            .where('active', 1)
            .andWhere(function slugOrId() {
                void this.where('slug', raw).orWhere('module_id', raw);
            })
            .first('module_id');

        if (row !== undefined) {
            return String((row as { module_id: string }).module_id);
        }

        return null;
    } catch {
        /** Kolom slug belum ada — resolve hanya by module_id. */
        const byId = await knex('fw_modules').where({ module_id: raw, active: 1 }).first('module_id');
        if (byId !== undefined) {
            return String((byId as { module_id: string }).module_id);
        }

        return null;
    }
}
