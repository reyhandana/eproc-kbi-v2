/**
 * Media latar halaman login — berkas di disk publik `login/` (slideshow).
 * Terpisah dari slot branding tunggal `login-bg`.
 */
import { createHash, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { errValidate } from './fwUserFacingErrors.js';
import { resolvePublicDiskRoot } from './appDataPaths.js';

/** Direktori relatif media login di bawah disk publik. */
export const FW_LOGIN_MEDIA_REL_DIR = 'login';

/** Ukuran maksimum unggahan (15 MB). */
export const FW_LOGIN_MEDIA_MAX_BYTES = 15 * 1024 * 1024;

/** Ekstensi gambar yang diizinkan. */
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

/** Ekstensi video yang diizinkan. */
const VIDEO_EXTS = new Set(['.mp4', '.webm']);

/** Item media untuk API / UI. */
export type FwLoginMediaItem = {
    name: string;
    path: string;
    type: 'image' | 'video';
};

function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Path absolut folder media login. */
export function getLoginMediaDirAbs(): string {
    return join(resolvePublicDiskRoot(), FW_LOGIN_MEDIA_REL_DIR);
}

/** Path relatif aman (hanya basename, tanpa traversal). */
export function sanitizeLoginMediaFileName(raw: unknown): string {
    const base = basename(trim(raw).replace(/\\/g, '/'));
    if (!base || base === '.' || base === '..') {
        throw errValidate('Nama berkas tidak valid.');
    }
    if (!/^[a-zA-Z0-9._-]+$/.test(base)) {
        throw errValidate('Nama berkas hanya boleh huruf, angka, titik, garis bawah, atau strip.');
    }
    return base;
}

/** Deteksi tipe media dari ekstensi. */
function mediaTypeFromExt(ext: string): 'image' | 'video' | null {
    const e = ext.toLowerCase();
    if (IMAGE_EXTS.has(e)) return 'image';
    if (VIDEO_EXTS.has(e)) return 'video';
    return null;
}

/** Daftar media di folder login (urut nama). */
export async function listLoginMedia(): Promise<FwLoginMediaItem[]> {
    const dir = getLoginMediaDirAbs();
    if (!existsSync(dir)) {
        return [];
    }
    const names = await readdir(dir);
    const out: FwLoginMediaItem[] = [];
    for (const name of names.sort((a, b) => a.localeCompare(b, 'en'))) {
        const type = mediaTypeFromExt(extname(name));
        if (!type) continue;
        out.push({
            name,
            path: `${FW_LOGIN_MEDIA_REL_DIR}/${name}`.replace(/\\/g, '/'),
            type,
        });
    }
    return out;
}

/** Decode unggahan base64 / data URL media login. */
export function decodeLoginMediaUpload(params: Record<string, unknown>): {
    buffer: Buffer;
    originalName: string;
} {
    const originalName = sanitizeLoginMediaFileName(params.file_name ?? params.name ?? 'upload.bin');
    const type = mediaTypeFromExt(extname(originalName));
    if (!type) {
        throw errValidate('Format tidak didukung. Gunakan JPG, PNG, WebP, GIF, MP4, atau WebM.');
    }
    const raw = trim(params.file_base64);
    if (!raw) {
        throw errValidate('Pilih berkas media.');
    }
    let b64 = raw;
    const dataUrl = raw.match(/^data:[^;]+;base64,(.+)$/i);
    if (dataUrl) {
        b64 = dataUrl[1];
    }
    const buffer = Buffer.from(b64, 'base64');
    if (buffer.length === 0) {
        throw errValidate('Berkas media tidak valid.');
    }
    if (buffer.length > FW_LOGIN_MEDIA_MAX_BYTES) {
        throw errValidate('Berkas terlalu besar (maks. 15 MB).');
    }
    return { buffer, originalName };
}

/** Nama berkas unik di folder login (pertahankan ekstensi asli). */
function uniqueLoginFileName(originalName: string): string {
    const ext = extname(originalName).toLowerCase() || '.bin';
    const stamp = Date.now().toString(36);
    const rand = randomBytes(4).toString('hex');
    const hash = createHash('sha1').update(`${originalName}|${stamp}`).digest('hex').slice(0, 8);
    return `login-${stamp}-${hash}${rand}${ext}`;
}

/** Unggah media ke disk publik `login/`. */
export async function uploadLoginMedia(
    buffer: Buffer,
    originalName: string,
): Promise<FwLoginMediaItem> {
    const safeOrig = sanitizeLoginMediaFileName(originalName);
    const type = mediaTypeFromExt(extname(safeOrig));
    if (!type) {
        throw errValidate('Format media tidak didukung.');
    }
    const dir = getLoginMediaDirAbs();
    await mkdir(dir, { recursive: true });
    const fileName = uniqueLoginFileName(safeOrig);
    const abs = join(dir, fileName);
    await writeFile(abs, buffer);
    return {
        name: fileName,
        path: `${FW_LOGIN_MEDIA_REL_DIR}/${fileName}`.replace(/\\/g, '/'),
        type,
    };
}

/** Hapus satu berkas media login. */
export async function deleteLoginMedia(fileNameRaw: unknown): Promise<void> {
    const fileName = sanitizeLoginMediaFileName(fileNameRaw);
    const abs = join(getLoginMediaDirAbs(), fileName);
    if (!existsSync(abs)) {
        throw errValidate('Berkas media tidak ditemukan.');
    }
    await unlink(abs);
}
