import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { errValidate } from './fwUserFacingErrors.js';
import { BERITA_MSG } from './eprocBeritaHelpers.js';
import { validateVendorUpload } from './vendorFileStorage.js';

/** Batas sampul berita, lebih ketat dari lampiran umum. */
const COVER_MAX_BYTES = 5 * 1024 * 1024;

/** Validasi sampul: gambar PNG, JPG, atau WEBP, maksimal 5 MB. */
export function validateBeritaCover(fileName: unknown, buffer: unknown): { ext: string } {
    if (Buffer.isBuffer(buffer) && buffer.length > COVER_MAX_BYTES) {
        throw errValidate(BERITA_MSG.SAMPUL);
    }
    const checked = validateVendorUpload('logo', fileName, buffer);
    return { ext: checked.ext };
}

/** Simpan sampul ke `berita/{id}/…` dan kembalikan URL `/storage/…`. */
export async function saveBeritaCover(beritaId: string, ext: string, buffer: Buffer): Promise<string> {
    const relDir = `berita/${beritaId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    const stored = `sampul_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}
