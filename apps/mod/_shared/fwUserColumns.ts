/** Kolom fw_users untuk SELECT/response — selaras apps/api/src/auth/fwUserColumns.ts (tanpa password). */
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

/** Daftar kolom SELECT dengan alias tabel opsional. */
export function fwUserPublicSelectColumns(tableAlias?: string): string[] {
    if (tableAlias === undefined || tableAlias === '') {
        return [...FW_USER_PUBLIC_COLUMNS];
    }
    return FW_USER_PUBLIC_COLUMNS.map((col) => `${tableAlias}.${col}`);
}
