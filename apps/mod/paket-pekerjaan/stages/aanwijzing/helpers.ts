import { errValidate } from '../../../_shared/fwUserFacingErrors.js';

/** Pesan pengguna Aanwijzing sisi penyedia. */
export const AW_MSG = {
    BELUM_ADA: 'Jadwal aanwijzing belum dibuat oleh panitia.',
    SELESAI: 'Aanwijzing sudah selesai, data tidak dapat diubah lagi.',
    PERTANYAAN_REQUIRED: 'Pertanyaan wajib diisi.',
    NOT_AVAILABLE: 'Data aanwijzing belum tersedia. Hubungi administrator.',
} as const;

/** Maksimal panjang pertanyaan forum. */
export const MAX_PERTANYAAN = 2000;

/** Aanwijzing yang sudah `selesai` tidak menerima kehadiran/pertanyaan baru. */
export function assertAanwijzingTerbuka(status: unknown): void {
    if (String(status ?? '') === 'selesai') {
        throw errValidate(AW_MSG.SELESAI);
    }
}
