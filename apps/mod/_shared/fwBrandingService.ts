import { existsSync } from 'node:fs';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import type { Knex } from 'knex';
import {
    FW_BRANDING_PATH_META_KEYS,
    FW_FAVICON_META_KEY,
    FW_LOGIN_BG_META_KEY,
    FW_LOGO_APP_META_KEY,
    FW_LOGO_APP_SHORT_META_KEY,
    FW_LOGO_LOGIN_META_KEY,
    FW_UI_APPEARANCE_GROUP_KODE,
} from './fwAppearanceConfig.js';
import { resolvePublicDiskRoot } from './appDataPaths.js';
import { getRepoRootFromHere } from './repoRoot.js';

/** Path relatif favicon bawaan i-Proc di repo (SSOT sebelum diunggah ke disk publik). */
export const FW_DEFAULT_FAVICON_REPO_REL = 'apps/web/resources/img/iprocfav.png';

/** user_id audit saat seed favicon bawaan tanpa sesi admin. */
export const FW_BRANDING_BOOTSTRAP_USER_ID = 'bootstrap';

/** Slot aset branding yang dapat diunggah. */
export type FwBrandingSlot = 'app' | 'app-short' | 'login' | 'favicon' | 'login-bg';

/** Ukuran maksimum unggahan logo PNG (512 KB). */
export const FW_LOGO_MAX_BYTES = 512 * 1024;

/** Ukuran maksimum favicon (256 KB). */
export const FW_FAVICON_MAX_BYTES = 256 * 1024;

/** Ukuran maksimum latar login (2 MB). */
export const FW_LOGIN_BG_MAX_BYTES = 2 * 1024 * 1024;

/** Direktori relatif penyimpanan aset branding (di bawah disk publik). */
export const FW_LOGO_REL_DIR = 'photo';

/** Definisi meta + nama berkas per slot. */
const SLOT_DEFS: Record<
    FwBrandingSlot,
    { metaKey: string; fileBase: string; desc: string; kode: string }
> = {
    app: {
        metaKey: FW_LOGO_APP_META_KEY,
        fileBase: 'logo-app',
        desc: 'Logo aplikasi (sidebar/header)',
        kode: '950',
    },
    'app-short': {
        metaKey: FW_LOGO_APP_SHORT_META_KEY,
        fileBase: 'logo-app-short',
        desc: 'Logo pendek (sidebar collapsed)',
        kode: '954',
    },
    login: {
        metaKey: FW_LOGO_LOGIN_META_KEY,
        fileBase: 'logo-login',
        desc: 'Logo halaman login',
        kode: '951',
    },
    favicon: {
        metaKey: FW_FAVICON_META_KEY,
        fileBase: 'favicon',
        desc: 'Favicon browser',
        kode: '952',
    },
    'login-bg': {
        metaKey: FW_LOGIN_BG_META_KEY,
        fileBase: 'login-bg',
        desc: 'Latar halaman login',
        kode: '953',
    },
};

function trim(v: unknown): string {
    return String(v ?? '').trim();
}

/** Normalisasi slot upload branding. */
export function normalizeBrandingSlot(raw: unknown): FwBrandingSlot | null {
    const s = trim(raw).toLowerCase();
    if (s === 'app' || s === 'app-short' || s === 'login' || s === 'favicon' || s === 'login-bg') {
        return s;
    }
    return null;
}

/** Path relatif default (PNG) — dipakai sebelum ekstensi diketahui dari unggahan. */
export function getLogoRelativePath(slot: FwBrandingSlot): string {
    const ext = slot === 'login-bg' ? 'jpg' : 'png';
    return `${FW_LOGO_REL_DIR}/${SLOT_DEFS[slot].fileBase}.${ext}`.replace(/\\/g, '/');
}

/** Path absolut dari path relatif di disk publik. */
export function resolvePublicAbsolutePath(relPath: string): string {
    return join(resolvePublicDiskRoot(), relPath.replace(/\\/g, '/'));
}

/** Path absolut berkas favicon bawaan di repo (bila ada). */
export function resolveDefaultFaviconSourcePath(): string {
    return join(getRepoRootFromHere(), FW_DEFAULT_FAVICON_REPO_REL);
}

/**
 * Salin favicon bawaan ke `photo/favicon.png` + fw_meta bila slot kosong atau berkas hilang.
 * Dipanggil dari konfigurasi-tampilan dan route branding publik.
 */
export async function ensureDefaultFavicon(knex: Knex, userId: string): Promise<string | null> {
    const src = resolveDefaultFaviconSourcePath();
    if (!existsSync(src)) {
        return null;
    }
    const paths = await loadBrandingPaths(knex);
    if (paths.favicon && brandLogoFileExists('favicon', paths.favicon)) {
        return paths.favicon;
    }
    const buffer = await readFile(src);
    const uploaded = await uploadBrandLogo(knex, userId, 'favicon', {
        buffer,
        ext: 'png',
        mime: 'image/png',
    });
    return uploaded.path;
}

/** Path absolut berkas logo/favicon/login-bg di disk (dari meta atau default). */
export function getLogoAbsolutePath(slot: FwBrandingSlot, relPath?: string): string {
    const rel = trim(relPath) || getLogoRelativePath(slot);
    return resolvePublicAbsolutePath(rel);
}

/** Cek magic bytes PNG. */
function isPngBuffer(buf: Buffer): boolean {
    return (
        buf.length >= 8 &&
        buf[0] === 0x89 &&
        buf[1] === 0x50 &&
        buf[2] === 0x4e &&
        buf[3] === 0x47 &&
        buf[4] === 0x0d &&
        buf[5] === 0x0a &&
        buf[6] === 0x1a &&
        buf[7] === 0x0a
    );
}

/** Cek magic bytes JPEG. */
function isJpegBuffer(buf: Buffer): boolean {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

/** Cek magic bytes WebP (RIFF….WEBP). */
function isWebpBuffer(buf: Buffer): boolean {
    return (
        buf.length >= 12 &&
        buf[0] === 0x52 &&
        buf[1] === 0x49 &&
        buf[2] === 0x46 &&
        buf[3] === 0x46 &&
        buf[8] === 0x57 &&
        buf[9] === 0x45 &&
        buf[10] === 0x42 &&
        buf[11] === 0x50
    );
}

/** Cek magic bytes ICO. */
function isIcoBuffer(buf: Buffer): boolean {
    return buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00;
}

/** Hasil decode unggahan aset branding. */
export type FwDecodedBrandUpload = {
    buffer: Buffer;
    ext: string;
    mime: string;
};

/** Decode unggahan base64 sesuai slot (format diizinkan berbeda). */
export function decodeBrandAssetUpload(
    slot: FwBrandingSlot,
    params: Record<string, unknown>,
): FwDecodedBrandUpload {
    const raw = trim(params.file_base64);
    if (!raw) {
        throw new Error('ERR_VALIDATE_422: Pilih berkas untuk diunggah.');
    }
    let b64 = raw;
    const dataUrl = raw.match(/^data:[^;]+;base64,(.+)$/i);
    if (dataUrl) {
        b64 = dataUrl[1];
    }
    const buffer = Buffer.from(b64, 'base64');
    if (buffer.length === 0) {
        throw new Error('ERR_VALIDATE_422: Berkas tidak valid.');
    }

    if (slot === 'app' || slot === 'app-short' || slot === 'login') {
        if (buffer.length > FW_LOGO_MAX_BYTES) {
            throw new Error('ERR_VALIDATE_422: Logo terlalu besar (maks. 512 KB).');
        }
        if (!isPngBuffer(buffer)) {
            throw new Error('ERR_VALIDATE_422: Logo harus berformat PNG.');
        }
        return { buffer, ext: 'png', mime: 'image/png' };
    }

    if (slot === 'favicon') {
        if (buffer.length > FW_FAVICON_MAX_BYTES) {
            throw new Error('ERR_VALIDATE_422: Favicon terlalu besar (maks. 256 KB).');
        }
        if (isPngBuffer(buffer)) {
            return { buffer, ext: 'png', mime: 'image/png' };
        }
        if (isIcoBuffer(buffer)) {
            return { buffer, ext: 'ico', mime: 'image/x-icon' };
        }
        if (isWebpBuffer(buffer)) {
            return { buffer, ext: 'webp', mime: 'image/webp' };
        }
        throw new Error('ERR_VALIDATE_422: Favicon harus PNG, ICO, atau WebP.');
    }

    // login-bg
    if (buffer.length > FW_LOGIN_BG_MAX_BYTES) {
        throw new Error('ERR_VALIDATE_422: Latar login terlalu besar (maks. 2 MB).');
    }
    if (isJpegBuffer(buffer)) {
        return { buffer, ext: 'jpg', mime: 'image/jpeg' };
    }
    if (isWebpBuffer(buffer)) {
        return { buffer, ext: 'webp', mime: 'image/webp' };
    }
    if (isPngBuffer(buffer)) {
        return { buffer, ext: 'png', mime: 'image/png' };
    }
    throw new Error('ERR_VALIDATE_422: Latar login harus JPEG, WebP, atau PNG.');
}

/** Alias lama — decode logo PNG (app/login). */
export function decodeLogoPngUpload(params: Record<string, unknown>): Buffer {
    return decodeBrandAssetUpload('app', params).buffer;
}

/** MIME dari path relatif aset branding. */
export function mimeFromBrandingPath(relPath: string): string {
    const ext = extname(relPath).toLowerCase();
    if (ext === '.jpg' || ext === '.jpeg') {
        return 'image/jpeg';
    }
    if (ext === '.webp') {
        return 'image/webp';
    }
    if (ext === '.ico') {
        return 'image/x-icon';
    }
    return 'image/png';
}

/** Pastikan baris fw_meta untuk path branding ada (idempoten). */
export async function ensureBrandingMetaRows(knex: Knex, userId: string): Promise<void> {
    const hasTable = await knex.schema.hasTable('fw_meta');
    if (!hasTable) {
        return;
    }

    for (const slot of Object.keys(SLOT_DEFS) as FwBrandingSlot[]) {
        const def = SLOT_DEFS[slot];
        const existing = await knex('fw_meta').where({ meta_key: def.metaKey }).first();
        if (existing) {
            continue;
        }
        await knex('fw_meta').insert({
            meta_key: def.metaKey,
            meta_desc: def.desc,
            meta_type: 'file',
            meta_value: '',
            aktif: 1,
            flag: 5,
            is_item: 1,
            kode: def.kode,
            kode_parent: FW_UI_APPEARANCE_GROUP_KODE,
            tipe: 2,
            user_input: userId,
            tgl_input: knex.fn.now(),
            user_update: userId,
            tgl_update: knex.fn.now(),
        });
    }
}

/** Path branding per slot. */
export type FwBrandingPaths = Record<FwBrandingSlot, string>;

/** Baca nilai path branding dari fw_meta. */
export async function loadBrandingPaths(knex: Knex): Promise<FwBrandingPaths> {
    const out: FwBrandingPaths = { app: '', 'app-short': '', login: '', favicon: '', 'login-bg': '' };
    try {
        const hasTable = await knex.schema.hasTable('fw_meta');
        if (!hasTable) {
            return out;
        }
        const rows = (await knex('fw_meta')
            .whereIn('meta_key', [...FW_BRANDING_PATH_META_KEYS])
            .select('meta_key', 'meta_value')) as { meta_key: string; meta_value: string | null }[];
        for (const row of rows) {
            const val = trim(row.meta_value);
            if (row.meta_key === FW_LOGO_APP_META_KEY && val) {
                out.app = val;
            }
            if (row.meta_key === FW_LOGO_APP_SHORT_META_KEY && val) {
                out['app-short'] = val;
            }
            if (row.meta_key === FW_LOGO_LOGIN_META_KEY && val) {
                out.login = val;
            }
            if (row.meta_key === FW_FAVICON_META_KEY && val) {
                out.favicon = val;
            }
            if (row.meta_key === FW_LOGIN_BG_META_KEY && val) {
                out['login-bg'] = val;
            }
        }
    } catch {
        /* tabel belum ada */
    }
    return out;
}

/** Simpan path branding relatif ke fw_meta (tanpa mengunggah berkas). */
export async function saveBrandingPaths(
    knex: Knex,
    userId: string,
    paths: Partial<
        Record<'logo_app' | 'logo_app_short' | 'logo_login' | 'favicon' | 'login_bg', string>
    >,
): Promise<void> {
    await ensureBrandingMetaRows(knex, userId);
    if (paths.logo_app !== undefined) {
        await setSlotMetaPath(knex, 'app', trim(paths.logo_app), userId);
    }
    if (paths.logo_app_short !== undefined) {
        await setSlotMetaPath(knex, 'app-short', trim(paths.logo_app_short), userId);
    }
    if (paths.logo_login !== undefined) {
        await setSlotMetaPath(knex, 'login', trim(paths.logo_login), userId);
    }
    if (paths.favicon !== undefined) {
        await setSlotMetaPath(knex, 'favicon', trim(paths.favicon), userId);
    }
    if (paths.login_bg !== undefined) {
        await setSlotMetaPath(knex, 'login-bg', trim(paths.login_bg), userId);
    }
}

/** Perbarui meta_value path di fw_meta. */
async function setSlotMetaPath(
    knex: Knex,
    slot: FwBrandingSlot,
    relPath: string,
    userId: string,
): Promise<void> {
    const def = SLOT_DEFS[slot];
    const updated = await knex('fw_meta')
        .where({ meta_key: def.metaKey })
        .update({
            meta_value: relPath,
            user_update: userId,
            tgl_update: knex.fn.now(),
        });
    if (!updated) {
        await knex('fw_meta').insert({
            meta_key: def.metaKey,
            meta_desc: def.desc,
            meta_type: 'file',
            meta_value: relPath,
            aktif: 1,
            flag: 5,
            is_item: 1,
            kode: def.kode,
            kode_parent: FW_UI_APPEARANCE_GROUP_KODE,
            tipe: 2,
            user_input: userId,
            tgl_input: knex.fn.now(),
            user_update: userId,
            tgl_update: knex.fn.now(),
        });
    }
}

/** Simpan aset branding ke disk publik dan perbarui fw_meta. */
export async function uploadBrandLogo(
    knex: Knex,
    userId: string,
    slot: FwBrandingSlot,
    decoded: Buffer | FwDecodedBrandUpload,
): Promise<{ path: string; slot: FwBrandingSlot }> {
    await ensureBrandingMetaRows(knex, userId);
    const asset: FwDecodedBrandUpload =
        Buffer.isBuffer(decoded) ? { buffer: decoded, ext: 'png', mime: 'image/png' } : decoded;
    const relPath = `${FW_LOGO_REL_DIR}/${SLOT_DEFS[slot].fileBase}.${asset.ext}`.replace(/\\/g, '/');
    const absPath = resolvePublicAbsolutePath(relPath);
    const root = resolvePublicDiskRoot();
    await mkdir(join(root, FW_LOGO_REL_DIR), { recursive: true });

    // Hapus berkas lama dengan ekstensi berbeda (favicon.ico → favicon.png, dll.)
    const paths = await loadBrandingPaths(knex);
    const prev = paths[slot];
    if (prev && prev !== relPath) {
        const prevAbs = resolvePublicAbsolutePath(prev);
        if (existsSync(prevAbs)) {
            await unlink(prevAbs);
        }
    }

    await writeFile(absPath, asset.buffer);
    await setSlotMetaPath(knex, slot, relPath, userId);
    return { path: relPath, slot };
}

/** Hapus berkas branding dan kosongkan meta. */
export async function deleteBrandLogo(
    knex: Knex,
    userId: string,
    slot: FwBrandingSlot,
): Promise<{ slot: FwBrandingSlot }> {
    await ensureBrandingMetaRows(knex, userId);
    const paths = await loadBrandingPaths(knex);
    const rel = paths[slot] || getLogoRelativePath(slot);
    const absPath = resolvePublicAbsolutePath(rel);
    if (existsSync(absPath)) {
        await unlink(absPath);
    }
    await setSlotMetaPath(knex, slot, '', userId);
    return { slot };
}

/** Cek apakah berkas slot ada di disk. */
export function brandLogoFileExists(slot: FwBrandingSlot, relPath?: string): boolean {
    const pathsRel = trim(relPath);
    if (pathsRel) {
        return existsSync(resolvePublicAbsolutePath(pathsRel));
    }
    return existsSync(getLogoAbsolutePath(slot));
}
