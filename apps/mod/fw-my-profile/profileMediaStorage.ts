import { existsSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { resolvePublicDiskRoot } from '../_shared/appDataPaths.js';
import { normalizeStoragePublicPath } from './storagePublicPath.js';

export type ProfileMediaKind = 'ttd' | 'paraf' | 'stempel';

const MAX_BYTES = 2 * 1024 * 1024;
const REL_DIR = 'spesimen';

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

/** Decode unggahan base64/data-URL dari modul profil. */
export function decodeProfileImageUpload(params: Record<string, unknown>): {
  buffer: Buffer;
  file_name: string;
  mime_type: string;
} {
  const raw = trim(params.file_base64);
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
  const fileName = trim(params.file_name) || `upload.${extensionForMime(detected)}`;
  return { buffer, file_name: fileName, mime_type: detected };
}

/** Simpan gambar spesimen/stempel ke disk publik; kembalikan path relatif `spesimen/…`. */
export async function saveProfileMediaImage(
  userId: string,
  kind: ProfileMediaKind,
  buffer: Buffer,
  mimeType: string,
  fileNameHint?: string,
): Promise<{ file_dst: string; mime_type: string; file_size: number }> {
  const detected = detectImageMime(buffer);
  if (detected === null) {
    throw new Error('ERR_VALIDATE_422: File harus berupa gambar.');
  }
  const ext = extname(fileNameHint ?? '').slice(1).toLowerCase() || extensionForMime(detected);
  const storedName = `${kind}_${String(Date.now())}_${randomBytes(6).toString('hex')}.${ext}`;
  const relDir = `${REL_DIR}/${userId}`.replace(/\\/g, '/');
  const absDir = join(resolvePublicDiskRoot(), relDir);
  await mkdir(absDir, { recursive: true });
  const absPath = join(absDir, storedName);
  await writeFile(absPath, buffer);
  const fileDst = `${relDir}/${storedName}`.replace(/\\/g, '/');
  return { file_dst: fileDst, mime_type: detected, file_size: buffer.length };
}

/** Path absolut berkas media profil dari `file_dst` relatif. */
export function resolveProfileMediaAbsolutePath(fileDst: string): string {
  const rel = trim(fileDst).replace(/^\/+/, '').replace(/^storage\//, '');
  if (!rel || rel.includes('..')) {
    throw new Error('ERR_VALIDATE_422: Berkas tidak ditemukan.');
  }
  return join(resolvePublicDiskRoot(), rel);
}

/** Hapus berkas media profil bila ada di disk. */
export async function deleteProfileMediaFile(fileDst: string | null | undefined): Promise<void> {
  const rel = trim(fileDst);
  if (!rel) return;
  try {
    const abs = resolveProfileMediaAbsolutePath(rel);
    if (existsSync(abs)) {
      await unlink(abs);
    }
  } catch {
    /* abaikan berkas hilang */
  }
}

/** URL publik untuk path relatif storage. */
export function resolvePublicMediaUrl(baseUrl: string | undefined, pathOrUrl: string | null | undefined): string {
  const normalized = normalizeStoragePublicPath(String(pathOrUrl ?? ''));
  if (!normalized) return '';
  if (/^https?:\/\//i.test(normalized)) return normalized;
  const base = String(baseUrl ?? '').replace(/\/+$/, '');
  return base ? `${base}${normalized}` : normalized;
}

/** Baca berkas gambar sebagai data URL untuk pratinjau modul. */
export async function readProfileMediaDataUrl(fileDst: string): Promise<string> {
  const abs = resolveProfileMediaAbsolutePath(fileDst);
  const buf = await readFile(abs);
  const ext = extname(abs).slice(1).toLowerCase() || 'png';
  const mime =
    ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'gif'
        ? 'image/gif'
        : ext === 'webp'
          ? 'image/webp'
          : 'image/png';
  return `data:${mime};base64,${buf.toString('base64')}`;
}
