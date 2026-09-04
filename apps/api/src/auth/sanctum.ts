import type { FwUserPublicRow } from './fwUserColumns.js';
import { normalizeStoragePublicPath } from '../http/storagePublicPath.js';

export type FwUserRow = FwUserPublicRow & {
    password: string;
};

/** Serialisasi baris `fw_users` untuk respons API (tanpa password). */
export function serializeUserForApi(row: FwUserPublicRow | FwUserRow): Record<string, unknown> {
    let meta: unknown = row.meta;
    if (typeof meta === 'string') {
        try {
            meta = JSON.parse(meta) as unknown;
        } catch {
            meta = null;
        }
    }

    return {
        user_id: row.user_id,
        username: row.username,
        nama: row.nama,
        email: row.email,
        no_hp: row.no_hp,
        nik: row.nik,
        avatar: normalizeStoragePublicPath(row.avatar) || row.avatar,
        isadmin: row.isadmin,
        param01: row.param01,
        param02: row.param02,
        param03: row.param03,
        param04: row.param04,
        param05: row.param05,
        param06: row.param06,
        param07: row.param07,
        param08: row.param08,
        param09: row.param09,
        param10: row.param10,
        meta: meta ?? null,
    };
}
