import { errValidate } from '../../_shared/fwUserFacingErrors.js';
import { saveVendorFile, validateVendorUpload } from '../../_shared/vendorFileStorage.js';
import { urlBerkasMilik } from '../helpers.js';
import type { VendorStageContext } from './types.js';

/** Pesan umum tahap sisi penyedia. */
export const STAGE_MSG = {
    BUKAN_BERJALAN: 'Tahap ini sedang tidak berjalan.',
    BERKAS_INVALID: 'Berkas tidak valid. Unggah ulang berkas Anda.',
    REQUIRED: 'Lengkapi isian yang wajib.',
    OP_TIDAK_DIKENAL: 'Aksi tidak dikenal untuk tahap ini.',
} as const;

/** Teks opsional (trim, dipotong) atau null. */
export function textOpt(v: unknown, max: number): string | null {
    const s = String(v ?? '').trim();
    return s === '' ? null : s.slice(0, max);
}

/** Teks wajib (trim, dipotong); lempar pesan bila kosong. */
export function textNeed(v: unknown, max: number, message: string): string {
    const s = textOpt(v, max);
    if (s === null) {
        throw errValidate(message);
    }
    return s;
}

/** Aksi tulis hanya saat tahap berjalan. */
export function assertBerjalan(c: VendorStageContext): void {
    if (c.tahapStatus !== 'ongoing') {
        throw errValidate(STAGE_MSG.BUKAN_BERJALAN);
    }
}

/** Unggah berkas ke folder penyedia sendiri; kembalikan URL + nama. */
export async function unggahBerkas(c: VendorStageContext): Promise<{ url: string; nama: string | null }> {
    const info = validateVendorUpload('lampiran', c.params.file_name, c.params.file);
    const url = await saveVendorFile(c.vendorId, info.purpose, info.ext, c.params.file as Buffer);
    return { url, nama: textOpt(c.params.file_name, 255) };
}

/** URL berkas dari klien: kosong → null; selain itu wajib berada di folder penyedia sendiri. */
export function urlMilikSendiri(c: VendorStageContext, v: unknown): string | null {
    const url = textOpt(v, 1000);
    if (url === null) {
        return null;
    }
    if (!urlBerkasMilik(url, c.vendorId)) {
        throw errValidate(STAGE_MSG.BERKAS_INVALID);
    }
    return url;
}
