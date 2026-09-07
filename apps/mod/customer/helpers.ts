import type { EprocFlags } from '../_shared/eprocFlags.js';
import { errValidate } from '../_shared/fwUserFacingErrors.js';

/** Pesan validasi domain customer. */
export const CUSTOMER_MSG = {
    NOT_FOUND: 'Data mitra tidak ditemukan.',
    NOT_AVAILABLE: 'Data mitra belum tersedia. Hubungi administrator.',
    TENANT: 'Organisasi tenant belum terpasang pada akun Anda. Hubungi administrator.',
    DISABLED: 'Master mitra / customer nonaktif untuk organisasi ini.',
    REQUIRED_FIELD: 'Lengkapi isian yang wajib.',
    NAMA_REQUIRED: 'Nama mitra wajib diisi.',
} as const;

/** Gate: flag customer harus on. */
export function assertCustomerEnabled(flags: EprocFlags): void {
    if (!flags.customer_enabled) {
        throw errValidate(CUSTOMER_MSG.DISABLED);
    }
}

/** Teks wajib, trim. */
export function requireText(value: unknown, message: string = CUSTOMER_MSG.REQUIRED_FIELD): string {
    const text = String(value ?? '').trim();
    if (text === '') {
        throw errValidate(message);
    }
    return text;
}

/** UUID string wajib. */
export function requireUuid(value: unknown, message: string = CUSTOMER_MSG.REQUIRED_FIELD): string {
    const text = requireText(value, message);
    const uuidRe =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRe.test(text)) {
        throw errValidate(message);
    }
    return text;
}
