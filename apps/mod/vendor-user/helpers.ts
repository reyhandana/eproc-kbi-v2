import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan user-facing khusus pairing vendor–user. */
export const VENDOR_USER_MSG = {
    NOT_FOUND: 'Pasangan user dan penyedia tidak ditemukan.',
    NOT_AVAILABLE: 'Data pairing penyedia belum tersedia. Hubungi administrator.',
    VENDOR_REQUIRED: 'Pilih penyedia.',
    USER_REQUIRED: 'Pilih pengguna yang akan ditautkan.',
    MODE_INVALID: 'Pilih cara penambahan: tautkan pengguna atau buat akun baru.',
    PERAN_INVALID: 'Peran harus PIC atau staf.',
    DUPLICATE_LINK: 'Pengguna ini sudah terhubung ke penyedia yang dipilih.',
    USER_NOT_FOUND: 'Pengguna tidak ditemukan.',
    VENDOR_NOT_FOUND: 'Penyedia tidak ditemukan.',
    LAST_PIC: 'Penyedia harus memiliki minimal satu akun terhubung.',
    GROUP_MISSING: 'Grup vendor belum tersedia. Hubungi administrator.',
} as const;

/** Peran yang diizinkan di vendor_user. */
export const VENDOR_USER_PERAN = ['pic', 'staff'] as const;

/** Mode insert: tautkan existing atau buat akun baru. */
export const INSERT_MODES = ['link', 'create'] as const;

/** Whitelist sort list (satu baris per penyedia) → ekspresi ORDER BY. */
export const SORT_FIELDS: Record<string, string> = {
    vendor_nama: 'v.vendor_nama',
    vendor_kode: 'v.vendor_kode',
    user_count: 'user_count',
    created_at: 'first_linked_at',
};

/** Mode insert dari payload; default link. */
export function parseInsertMode(value: unknown): (typeof INSERT_MODES)[number] {
    const raw = String(value ?? 'link').trim().toLowerCase();
    if (raw === 'create' || raw === 'buat' || raw === 'new') {
        return 'create';
    }
    if (raw === 'link' || raw === 'tautkan' || raw === 'existing' || raw === '') {
        return 'link';
    }
    throw errValidate(VENDOR_USER_MSG.MODE_INVALID);
}

/** Validasi peran pic|staff. */
export function requirePeran(value: unknown): (typeof VENDOR_USER_PERAN)[number] {
    const raw = String(value ?? 'pic').trim().toLowerCase();
    if (raw === 'pic' || raw === 'staff') {
        return raw;
    }
    throw errValidate(VENDOR_USER_MSG.PERAN_INVALID);
}

/** Boolean dari payload (true/1/"true"). */
export function parseBool(value: unknown, defaultValue = false): boolean {
    if (value === undefined || value === null || value === '') {
        return defaultValue;
    }
    return value === true || value === 1 || value === '1' || String(value).toLowerCase() === 'true';
}

/** Resolve sort_field/sort_order ke kolom SQL + arah (default nama penyedia). */
export function resolveVendorUserSort(
    sortField: unknown,
    sortOrder: unknown,
): { column: string; direction: 'asc' | 'desc' } {
    const key = String(sortField ?? '').trim();
    const column = SORT_FIELDS[key] ?? 'v.vendor_nama';
    const orderRaw = String(sortOrder ?? 'asc').trim().toLowerCase();
    const direction: 'asc' | 'desc' = orderRaw === 'desc' ? 'desc' : 'asc';
    return { column, direction };
}

/** Label peran untuk UI/export. */
export function peranLabel(peran: unknown): string {
    return String(peran).toLowerCase() === 'staff' ? 'Staf' : 'PIC';
}
