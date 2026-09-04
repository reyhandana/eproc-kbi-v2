import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { resolvePublicDiskRoot } from '../_shared/appDataPaths.js';

const MAX_BYTES = 2 * 1024 * 1024;
const REL_DIR = 'chat/groups';

function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Deteksi MIME gambar dari magic bytes. */
function detectImageMime(buf: Buffer): string | null {
    if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return 'image/png';
    }
    if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
        return 'image/jpeg';
    }
    if (buf.length >= 6 && buf.toString('ascii', 0, 6) === 'GIF87a') return 'image/gif';
    if (buf.length >= 6 && buf.toString('ascii', 0, 6) === 'GIF89a') return 'image/gif';
    if (buf.length >= 12 && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
    return null;
}

/** Ekstensi berkas dari MIME gambar. */
function extensionForMime(mime: string): string {
    if (mime === 'image/jpeg') return 'jpg';
    if (mime === 'image/gif') return 'gif';
    if (mime === 'image/webp') return 'webp';
    return 'png';
}

/** Normalisasi path avatar grup ke relatif disk (`chat/groups/…`). */
function normalizeGroupAvatarRelPath(pathOrUrl: string): string {
    let rel = trim(pathOrUrl).replace(/^\/+/, '');
    if (rel.startsWith('storage/')) {
        rel = rel.slice('storage/'.length);
    }
    if (rel.includes('..')) {
        throw new Error('ERR_VALIDATE_422: path avatar tidak valid');
    }
    return rel;
}

/** Decode unggahan base64/data-URL avatar grup. */
export function decodeGroupAvatarUpload(params: Record<string, unknown>): {
    buffer: Buffer;
    file_name: string;
    mime_type: string;
} {
    const raw = trim(params.file_base64) || trim(params.avatar_file_base64);
    if (!raw) {
        throw new Error('ERR_VALIDATE_422: Pilih gambar untuk diunggah.');
    }
    let mimeType = trim(params.mime_type) || 'image/png';
    let b64 = raw;
    const m = /^data:([^;]+);base64,(.+)$/i.exec(raw);
    if (m) {
        mimeType = m[1] ?? mimeType;
        b64 = m[2] ?? '';
    }
    const buffer = Buffer.from(b64, 'base64');
    if (buffer.length === 0) {
        throw new Error('ERR_VALIDATE_422: Berkas gambar tidak valid.');
    }
    if (buffer.length > MAX_BYTES) {
        throw new Error('ERR_VALIDATE_422: Ukuran maksimal 2 MB.');
    }
    const detected = detectImageMime(buffer);
    if (detected === null) {
        throw new Error('ERR_VALIDATE_422: File harus berupa gambar.');
    }
    const fileName = trim(params.file_name) || `avatar.${extensionForMime(detected)}`;
    return { buffer, file_name: fileName, mime_type: detected };
}

/** Simpan avatar grup ke disk publik; kembalikan URL `/storage/…`. */
export async function saveGroupAvatarImage(
    chatGroupId: number,
    buffer: Buffer,
    mimeType: string,
    fileNameHint?: string,
): Promise<{ url: string; storage_path: string }> {
    const detected = detectImageMime(buffer);
    if (detected === null) {
        throw new Error('ERR_VALIDATE_422: File harus berupa gambar.');
    }
    const ext = extname(fileNameHint ?? '').slice(1).toLowerCase() || extensionForMime(detected);
    const storedName = `avatar_${String(Date.now())}_${randomBytes(6).toString('hex')}.${ext}`;
    const relDir = `${REL_DIR}/${chatGroupId}`.replace(/\\/g, '/');
    const root = resolvePublicDiskRoot();
    const absDir = join(root, relDir);
    await mkdir(absDir, { recursive: true });
    const relPath = `${relDir}/${storedName}`.replace(/\\/g, '/');
    await writeFile(join(root, relPath), buffer);
    return { url: `/storage/${relPath}`, storage_path: relPath };
}

/** Hapus berkas avatar grup lama dari disk bila ada. */
export async function deleteGroupAvatarFile(avatarPath: string | null | undefined): Promise<void> {
    const raw = trim(avatarPath);
    if (!raw) return;
    try {
        const rel = normalizeGroupAvatarRelPath(raw);
        if (!rel.startsWith(`${REL_DIR}/`)) return;
        const abs = join(resolvePublicDiskRoot(), rel);
        if (existsSync(abs)) {
            await unlink(abs);
        }
    } catch {
        /* abaikan berkas hilang */
    }
}
