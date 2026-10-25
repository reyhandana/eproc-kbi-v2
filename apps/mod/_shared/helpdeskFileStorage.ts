import { randomBytes } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { helpdeskFileUrlSafe } from './eprocHelpdeskHelpers.js';
import { validateVendorUpload } from './vendorFileStorage.js';

/** Validasi lampiran tiket (PDF, gambar, Word, Excel, maks. 10 MB). */
export function validateHelpdeskUpload(fileName: unknown, buffer: unknown) {
    return validateVendorUpload('lampiran', fileName, buffer);
}

/** Simpan berkas ke `helpdesk/{tiketId}/…`; URL `/storage/…`. */
export async function saveHelpdeskFile(tiketId: string, ext: string, buffer: Buffer): Promise<string> {
    const relDir = `helpdesk/${tiketId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    const stored = `lampiran_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}

/** Hapus berkas dari disk bila URL-nya milik tiket ini. Gagal hapus tidak menggagalkan data. */
export async function removeHelpdeskFile(tiketId: string, url: unknown): Promise<void> {
    const value = String(url ?? '');
    if (!helpdeskFileUrlSafe(value, tiketId)) return;
    const rel = value.replace(/^\/storage\//, '');
    try {
        await unlink(join(resolvePublicDiskRoot(), rel));
    } catch {
        /* berkas boleh sudah tidak ada */
    }
}
