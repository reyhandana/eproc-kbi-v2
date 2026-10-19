import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { validateVendorUpload } from './vendorFileStorage.js';

/** Validasi berkas dokumen PR (reuse aturan vendor purpose dokumen). */
export function validateRequestUpload(fileName: unknown, buffer: unknown) {
    return validateVendorUpload('dokumen', fileName, buffer);
}

/** Simpan berkas ke `request/{requestId}/…`; URL `/storage/…`. */
export async function saveRequestFile(requestId: string, ext: string, buffer: Buffer): Promise<string> {
    const relDir = `request/${requestId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    const stored = `dokumen_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}
