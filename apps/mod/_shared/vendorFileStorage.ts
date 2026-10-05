import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { errValidate } from './fwUserFacingErrors.js';

/** Ukuran maksimal berkas penyedia (10 MB). */
export const VENDOR_FILE_MAX_BYTES = 10 * 1024 * 1024;

/** Tujuan unggahan → awalan nama berkas (juga whitelist `purpose`). */
export const VENDOR_FILE_PURPOSES = ['logo', 'kop', 'dokumen', 'lampiran'] as const;

/** Ekstensi yang diizinkan beserta MIME-nya. */
const ALLOWED: Record<string, string> = {
    pdf: 'application/pdf',
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** Pesan pengguna unggahan berkas. */
export const VENDOR_FILE_MSG = {
    EMPTY: 'Pilih berkas yang akan diunggah.',
    TOO_BIG: 'Ukuran berkas maksimal 10 MB.',
    TYPE: 'Jenis berkas tidak didukung. Gunakan PDF, gambar (PNG/JPG/WEBP), Word, atau Excel.',
    MISMATCH: 'Isi berkas tidak sesuai dengan ekstensinya.',
    IMAGE_ONLY: 'Logo dan KOP surat harus berupa gambar (PNG/JPG/WEBP).',
    PURPOSE: 'Tujuan unggahan tidak valid.',
} as const;

/** Apakah isi berkas cocok dengan ekstensi (magic bytes untuk PDF/gambar/Office). */
function contentMatches(ext: string, b: Buffer): boolean {
    if (ext === 'pdf') return b.length > 4 && b.toString('ascii', 0, 5) === '%PDF-';
    if (ext === 'png') return b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
    if (ext === 'jpg' || ext === 'jpeg') return b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
    if (ext === 'webp') return b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
    if (ext === 'docx' || ext === 'xlsx') return b.length > 4 && b[0] === 0x50 && b[1] === 0x4b; // zip
    if (ext === 'doc' || ext === 'xls') return b.length > 4 && b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0; // OLE2
    return false;
}

/** Validasi unggahan: tujuan, ukuran, ekstensi, dan isi berkas; kembalikan ekstensi + MIME. */
export function validateVendorUpload(
    purpose: unknown,
    fileName: unknown,
    buffer: unknown,
): { purpose: (typeof VENDOR_FILE_PURPOSES)[number]; ext: string; mime: string } {
    const p = String(purpose ?? 'dokumen').trim().toLowerCase() as (typeof VENDOR_FILE_PURPOSES)[number];
    if (!(VENDOR_FILE_PURPOSES as readonly string[]).includes(p)) {
        throw errValidate(VENDOR_FILE_MSG.PURPOSE);
    }
    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
        throw errValidate(VENDOR_FILE_MSG.EMPTY);
    }
    if (buffer.length > VENDOR_FILE_MAX_BYTES) {
        throw errValidate(VENDOR_FILE_MSG.TOO_BIG);
    }
    const ext = extname(String(fileName ?? '')).slice(1).toLowerCase();
    const mime = ALLOWED[ext];
    if (!mime) {
        throw errValidate(VENDOR_FILE_MSG.TYPE);
    }
    if ((p === 'logo' || p === 'kop') && !mime.startsWith('image/')) {
        throw errValidate(VENDOR_FILE_MSG.IMAGE_ONLY);
    }
    if (!contentMatches(ext, buffer)) {
        throw errValidate(VENDOR_FILE_MSG.MISMATCH);
    }
    return { purpose: p, ext, mime };
}

/** Simpan berkas ke disk publik `vendor/{vendorId}/…` dengan nama acak; kembalikan URL relatif `/storage/…`. */
export async function saveVendorFile(vendorId: string, purpose: string, ext: string, buffer: Buffer): Promise<string> {
    const relDir = `vendor/${vendorId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    // Nama acak (tidak bisa ditebak) karena /storage disajikan publik.
    const stored = `${purpose}_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}
