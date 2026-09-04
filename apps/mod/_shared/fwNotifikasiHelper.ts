import type { Knex } from 'knex';
import { publishFwRealtimeEvent } from './fwRealtimePublish.js';

/** Parameter insert notifikasi internal lintas modul. */
export type CreateFwNotifikasiParams = {
    user_id: string;
    jenis?: string;
    judul: string;
    pesan?: string | null;
    module_id?: string | null;
    entity_type?: string | null;
    entity_id?: string | null;
    meta?: unknown;
};

/**
 * Buat baris fw_notifikasi lalu push event notifikasi.new ke user terkait.
 * Dipakai modul lain tanpa action API publik data_insert.
 */
export async function createFwNotifikasi(
    knex: Knex,
    params: CreateFwNotifikasiParams,
): Promise<Record<string, unknown>> {
    const userId = String(params.user_id ?? '').trim();
    if (userId === '') {
        throw new Error('ERR_VALIDATE_422: user_id wajib');
    }
    const judul = String(params.judul ?? '').trim();
    if (judul === '') {
        throw new Error('ERR_VALIDATE_422: judul wajib');
    }
    const jenisRaw = String(params.jenis ?? 'info').trim();
    const jenis = jenisRaw === '' ? 'info' : jenisRaw;
    const now = new Date();

    const insertRow = {
        user_id: userId,
        jenis,
        judul,
        pesan: params.pesan ?? null,
        module_id: params.module_id ?? null,
        entity_type: params.entity_type ?? null,
        entity_id: params.entity_id ?? null,
        meta: params.meta ?? null,
        created_at: now,
        updated_at: now,
    };

    const inserted = await knex('fw_notifikasi').insert(insertRow).returning('*');
    const row = (Array.isArray(inserted) ? inserted[0] : inserted) as Record<string, unknown>;

    publishFwRealtimeEvent(
        { userId, channel: 'notifikasi' },
        'notifikasi.new',
        {
            id: Number(row.id ?? 0),
            judul,
            jenis,
            module_id: params.module_id ?? null,
        },
    );

    return row;
}
