import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna Beauty Contest sisi penyedia. */
export const BC_VENDOR_MSG = {
    BELUM_ADA: 'Jadwal beauty contest belum dibuat oleh panitia.',
    SELESAI: 'Beauty contest sudah selesai, data tidak dapat diubah lagi.',
    NOT_AVAILABLE: 'Data beauty contest belum tersedia. Hubungi administrator.',
} as const;

/** Sesi `selesai` tidak menerima kehadiran baru. */
export function assertSesiTerbuka(status: unknown): void {
    if (String(status ?? '') === 'selesai') {
        throw errValidate(BC_VENDOR_MSG.SELESAI);
    }
}
