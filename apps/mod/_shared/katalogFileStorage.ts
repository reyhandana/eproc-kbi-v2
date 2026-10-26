import { randomBytes } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { validateVendorUpload } from './vendorFileStorage.js';

/** Jenis dokumen item katalog (kolom DB). */
export type KatalogDokumenJenis = 'gambar' | 'brosur' | 'lain';

/** Tentukan jenis dari MIME hasil validasi. */
export function resolveKatalogDokumenJenis(mime: string, hint?: unknown): KatalogDokumenJenis {
    const h = String(hint ?? '').trim().toLowerCase();
    if (h === 'gambar' || h === 'brosur' || h === 'lain') return h;
    if (mime.startsWith('image/')) return 'gambar';
    if (mime === 'application/pdf') return 'brosur';
    return 'lain';
}

/** Validasi unggahan item katalog (reuse aturan vendor: ≤10MB, PDF/gambar/Office). */
export function validateKatalogItemUpload(
    fileName: unknown,
    buffer: unknown,
    jenisHint?: unknown,
): { ext: string; mime: string; jenis: KatalogDokumenJenis } {
    const { ext, mime } = validateVendorUpload('dokumen', fileName, buffer);
    return { ext, mime, jenis: resolveKatalogDokumenJenis(mime, jenisHint) };
}

/** Simpan ke disk publik `katalog/{itemId}/…`; kembalikan URL `/storage/…`. */
export async function saveKatalogItemFile(
    itemId: string,
    jenis: string,
    ext: string,
    buffer: Buffer,
): Promise<string> {
    const relDir = `katalog/${itemId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    const stored = `${jenis}_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}

/** Validasi unggahan dokumen kontrak katalog. */
export function validateKatalogKontrakUpload(
    fileName: unknown,
    buffer: unknown,
): { ext: string; mime: string } {
    const { ext, mime } = validateVendorUpload('dokumen', fileName, buffer);
    return { ext, mime };
}

/** Simpan ke disk publik `katalog-kontrak/{kontrakId}/…`; kembalikan URL `/storage/…`. */
export async function saveKatalogKontrakFile(
    kontrakId: string,
    ext: string,
    buffer: Buffer,
): Promise<string> {
    const relDir = `katalog-kontrak/${kontrakId}`;
    const absDir = join(resolvePublicDiskRoot(), relDir);
    await mkdir(absDir, { recursive: true });
    const stored = `dok_${String(Date.now())}_${randomBytes(8).toString('hex')}.${ext}`;
    await writeFile(join(absDir, stored), buffer);
    return `/storage/${relDir}/${stored}`;
}
