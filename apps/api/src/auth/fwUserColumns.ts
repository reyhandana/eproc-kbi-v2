import type { Knex } from 'knex';

/** Kolom fw_users yang boleh di context API / response (tanpa password). */
export const FW_USER_PUBLIC_COLUMNS = [
    'user_id',
    'username',
    'nama',
    'email',
    'no_hp',
    'nik',
    'active',
    'isadmin',
    'avatar',
    'meta',
    'param01',
    'param02',
    'param03',
    'param04',
    'param05',
    'param06',
    'param07',
    'param08',
    'param09',
    'param10',
    'last_login',
] as const;

/** Baris fw_users tanpa kolom password — context handler & boot. */
export type FwUserPublicRow = {
    user_id: string;
    username: string;
    nama: string | null;
    email: string | null;
    no_hp: string | null;
    nik: string | null;
    avatar: string | null;
    active: number;
    isadmin: number;
    param01: string | null;
    param02: string | null;
    param03: string | null;
    param04: string | null;
    param05: string | null;
    param06: string | null;
    param07: string | null;
    param08: string | null;
    param09: string | null;
    param10: string | null;
    meta: string | Buffer | Record<string, unknown> | null;
    last_login?: Date | string | null;
};

/** Daftar kolom SELECT dengan alias tabel opsional (mis. `u.user_id`). */
export function fwUserPublicSelectColumns(tableAlias?: string): string[] {
    if (tableAlias === undefined || tableAlias === '') {
        return [...FW_USER_PUBLIC_COLUMNS];
    }
    return FW_USER_PUBLIC_COLUMNS.map((col) => `${tableAlias}.${col}`);
}

/** Muat baris user tanpa kolom password. */
export async function loadFwUserPublic(
    knex: Knex,
    userId: string,
): Promise<FwUserPublicRow | undefined> {
    const row = await knex('fw_users')
        .where({ user_id: userId })
        .select([...FW_USER_PUBLIC_COLUMNS])
        .first();

    return row as FwUserPublicRow | undefined;
}

/** Ambil hash password untuk verifikasi (login / verifyPassword handler). */
export async function loadFwUserPasswordHash(knex: Knex, userId: string): Promise<string> {
    const row = (await knex('fw_users').where({ user_id: userId }).select('password').first()) as
        | { password?: unknown }
        | undefined;
    if (row === undefined) {
        return '';
    }
    return typeof row.password === 'string' ? row.password : String(row.password ?? '');
}
