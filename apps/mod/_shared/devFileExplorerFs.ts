import { createHmac } from 'node:crypto';
import {
    existsSync,
    readFileSync,
    readdirSync,
    realpathSync,
    statSync,
} from 'node:fs';
import { basename, extname, join, relative, sep } from 'node:path';
import { getRepoRootFromHere } from './repoRoot.js';

export type DevFileExplorerRoot = { label: string; path: string };

export type DevFileExplorerConfig = {
    roots: DevFileExplorerRoot[];
    allowedExtensions: string[];
    maxReadBytes: number;
    maxStreamBytes: number;
    maxListEntries: number;
    listDotfiles: boolean;
};

function parseBool(raw: string | undefined, fallback: boolean): boolean {
    if (raw === undefined || raw === '') {
        return fallback;
    }

    return raw === 'true' || raw === '1';
}

function parseIntEnv(raw: string | undefined, fallback: number): number {
    if (raw === undefined || raw === '') {
        return fallback;
    }
    const n = Number.parseInt(raw, 10);

    return Number.isFinite(n) ? n : fallback;
}

/** Ekstensi default dev — tanpa `.env` di production kecuali diizinkan eksplisit. */
function defaultAllowedExtensions(): string {
    const devExt =
        '.txt,.md,.php,.vue,.json,.sql,.css,.js,.ts,.html,.htm,.yml,.yaml,.xml,.scss,.sass,.less,.sh,.bat,.ini,.mdc,.mjs,.cjs,.png,.jpg,.jpeg,.gif,.webp,.svg,.bmp,.ico,.avif,.mp3,.wav,.ogg,.flac,.m4a,.aac,.opus,.mp4,.webm,.ogv,.mov,.m4v,.mkv,.avi';
    const nodeEnv = process.env.NODE_ENV ?? 'development';
    const allowEnv = parseBool(process.env.DEV_FILE_EXPLORER_ALLOW_ENV, false);
    if (nodeEnv !== 'production' || allowEnv) {
        return `${devExt},.env`;
    }
    return devExt;
}

/** Blokir berkas sensitif (`.env`, `.env.local`, …) kecuali override eksplisit. */
function isSensitiveEnvFileName(name: string): boolean {
    if (parseBool(process.env.DEV_FILE_EXPLORER_ALLOW_ENV, false)) {
        return false;
    }
    const base = basename(name).toLowerCase();
    return base === '.env' || base.startsWith('.env.');
}

export function loadDevFileExplorerConfig(): DevFileExplorerConfig {
    const roots = configuredRoots();
    const raw = (process.env.DEV_FILE_EXPLORER_ALLOWED_EXTENSIONS ?? '').trim();
    const defaultExt = defaultAllowedExtensions();
    const allowed = normalizedAllowedExtensions(raw !== '' ? raw : defaultExt);

    return {
        roots,
        allowedExtensions: allowed,
        maxReadBytes: parseIntEnv(process.env.DEV_FILE_EXPLORER_MAX_READ_BYTES, 524288),
        maxStreamBytes: parseIntEnv(process.env.DEV_FILE_EXPLORER_MAX_STREAM_BYTES, 104857600),
        maxListEntries: parseIntEnv(process.env.DEV_FILE_EXPLORER_MAX_LIST_ENTRIES, 1000),
        listDotfiles: parseBool(process.env.DEV_FILE_EXPLORER_LIST_DOTFILES, false),
    };
}

function isAbsolutePath(p: string): boolean {
    if (p.startsWith('/')) {
        return true;
    }

    return /^[A-Za-z]:[\\/]/.test(p);
}

function resolveConfiguredPath(pathInput: string): string | null {
    let path = pathInput.trim();
    if (path === '') {
        return null;
    }

    const base = getRepoRootFromHere();
    if (!isAbsolutePath(path)) {
        path = join(base, path);
    }

    try {
        const real = realpathSync(path);
        if (!existsSync(real) || !statSync(real).isDirectory()) {
            return null;
        }

        return real;
    } catch {
        return null;
    }
}

function configuredRoots(): DevFileExplorerRoot[] {
    const raw = String(process.env.DEV_FILE_EXPLORER_ROOTS ?? '');
    const labelsRaw = String(process.env.DEV_FILE_EXPLORER_ROOT_LABELS ?? '');
    const paths = raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p !== '');
    const labels = labelsRaw.split(',').map((l) => l.trim());

    const out: DevFileExplorerRoot[] = [];
    for (let i = 0; i < paths.length; i++) {
        const path = paths[i];
        const resolved = resolveConfiguredPath(path);
        if (resolved === null) {
            continue;
        }
        const label = (labels[i] ?? '') !== '' ? labels[i]! : basename(resolved);
        out.push({ label, path: resolved });
    }

    return out;
}

function normalizedAllowedExtensions(raw: string): string[] {
    const parts = raw
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p !== '');
    const out: string[] = [];
    for (const p of parts) {
        let low = p.toLowerCase();
        if (!low.startsWith('.')) {
            low = `.${low}`;
        }
        out.push(low);
    }

    return [...new Set(out)];
}

export function streamableMediaMeta(extensionWithoutDot: string): { mime: string; media: 'image' | 'audio' | 'video' } | null {
    const ext = extensionWithoutDot.toLowerCase();

    const m: Record<string, { mime: string; media: 'image' | 'audio' | 'video' }> = {
        png: { mime: 'image/png', media: 'image' },
        jpg: { mime: 'image/jpeg', media: 'image' },
        jpeg: { mime: 'image/jpeg', media: 'image' },
        gif: { mime: 'image/gif', media: 'image' },
        webp: { mime: 'image/webp', media: 'image' },
        bmp: { mime: 'image/bmp', media: 'image' },
        ico: { mime: 'image/x-icon', media: 'image' },
        avif: { mime: 'image/avif', media: 'image' },
        svg: { mime: 'image/svg+xml', media: 'image' },
        mp3: { mime: 'audio/mpeg', media: 'audio' },
        wav: { mime: 'audio/wav', media: 'audio' },
        ogg: { mime: 'audio/ogg', media: 'audio' },
        flac: { mime: 'audio/flac', media: 'audio' },
        m4a: { mime: 'audio/mp4', media: 'audio' },
        aac: { mime: 'audio/aac', media: 'audio' },
        opus: { mime: 'audio/opus', media: 'audio' },
        mp4: { mime: 'video/mp4', media: 'video' },
        webm: { mime: 'video/webm', media: 'video' },
        ogv: { mime: 'video/ogg', media: 'video' },
        mov: { mime: 'video/quicktime', media: 'video' },
        m4v: { mime: 'video/x-m4v', media: 'video' },
        mkv: { mime: 'video/x-matroska', media: 'video' },
        avi: { mime: 'video/x-msvideo', media: 'video' },
    };

    return m[ext] ?? null;
}

function normalizeSubpathSegments(subpath: string): string {
    let s = subpath.replace(/\\/g, '/').trim();
    s = s.replace(/^\/+|\/+$/g, '');
    if (s === '') {
        return '';
    }

    const parts = s.split('/');
    const out: string[] = [];
    for (const p of parts) {
        if (p === '' || p === '.') {
            continue;
        }
        if (p === '..') {
            throw new Error('ERR_VALIDATE_422: Path tidak valid');
        }
        if (p.includes('\0')) {
            throw new Error('ERR_VALIDATE_422: Path tidak valid');
        }
        out.push(p);
    }

    return out.join(sep);
}

export function normalizeSubpathString(subpath: string): string {
    return subpath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
}

function joinSubpath(subpath: string, name: string): string {
    const base = normalizeSubpathString(subpath);

    return base === '' ? name : `${base}/${name}`;
}

function assertWithinRoot(baseReal: string, candidateReal: string): void {
    const baseNorm = baseReal.replace(/[/\\]+$/, '');
    const candNorm = candidateReal.replace(/[/\\]+$/, '');
    if (candNorm === baseNorm) {
        return;
    }

    const rel = relative(baseNorm, candNorm);
    if (rel.startsWith('..') || rel.includes(`..${sep}`)) {
        throw new Error('ERR_VALIDATE_422: Path di luar root yang diizinkan');
    }
}

export function resolveUnderRoot(baseReal: string, subpath: string, requireDirectory: boolean): string {
    const normalized = normalizeSubpathSegments(subpath);
    let candidate = baseReal;
    if (normalized !== '') {
        candidate = join(baseReal, normalized);
    }

    let real: string;
    try {
        real = realpathSync(candidate);
    } catch {
        throw new Error('ERR_VALIDATE_422: Path tidak ditemukan');
    }

    assertWithinRoot(baseReal, real);

    const st = statSync(real);
    if (requireDirectory && !st.isDirectory()) {
        throw new Error('ERR_VALIDATE_422: Bukan direktori');
    }
    if (!requireDirectory && st.isDirectory()) {
        throw new Error('ERR_VALIDATE_422: Target adalah direktori, bukan berkas');
    }

    return real;
}

function isFileReadableByPolicy(filePath: string, allowed: string[]): boolean {
    if (isSensitiveEnvFileName(filePath)) {
        return false;
    }
    const withDot = extname(filePath).toLowerCase();

    return withDot !== '' && allowed.includes(withDot);
}

export function encodeSubpathForQuery(subpath: string): string {
    const n = normalizeSubpathString(subpath);

    return Buffer.from(n, 'utf8').toString('base64url');
}

export function decodeSubpathFromQuery(p: string): string {
    if (p === '') {
        return '';
    }

    return Buffer.from(p, 'base64url').toString('utf8');
}

/** Secret HMAC URL preview — wajib FW_SIGNED_URL_SECRET di production (A13c). */
export function getSignedUrlSecret(): Buffer {
    const explicit = (process.env.FW_SIGNED_URL_SECRET ?? '').trim();
    if (explicit.length >= 16) {
        if (process.env.NODE_ENV === 'production' && explicit.length < 32) {
            throw new Error('FW_SIGNED_URL_SECRET minimal 32 karakter di production.');
        }

        return Buffer.from(explicit, 'utf8');
    }

    const isProd = process.env.NODE_ENV === 'production';
    if (isProd) {
        throw new Error(
            'FW_SIGNED_URL_SECRET wajib diisi di production (minimal 32 karakter) untuk URL preview bertanda tangan.',
        );
    }

    const hex = (process.env.FW_ENCRYPT_KEY ?? '').trim();
    if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        return Buffer.from(hex, 'hex');
    }

    return Buffer.from('fw-integra-dev-file-explorer-fallback-secret', 'utf8');
}

export function signPreviewQuery(root: string, p: string, expires: string, secret: Buffer): string {
    return createHmac('sha256', secret).update(`${root}|${p}|${expires}`).digest('hex');
}

export function verifyPreviewQuery(
    root: string,
    p: string,
    expires: string,
    signature: string,
    secret: Buffer,
): boolean {
    const expected = signPreviewQuery(root, p, expires, secret);
    if (expected.length !== signature.length) {
        return false;
    }

    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');

    if (a.length !== b.length) {
        return false;
    }

    let ok = 0;
    for (let i = 0; i < a.length; i++) {
        ok |= a[i]! ^ b[i]!;
    }

    return ok === 0;
}

export function buildPublicPreviewUrl(
    publicBaseUrl: string,
    rootIndex: number,
    subpath: string,
    ttlSec: number,
): string {
    const p = encodeSubpathForQuery(subpath);
    const expires = String(Math.floor(Date.now() / 1000) + ttlSec);
    const secret = getSignedUrlSecret();
    const sig = signPreviewQuery(String(rootIndex), p, expires, secret);
    const base = publicBaseUrl.replace(/\/+$/, '');
    const q = new URLSearchParams({
        root: String(rootIndex),
        p,
        expires,
        signature: sig,
    });

    return `${base}/api/dev-file-explorer/preview?${q.toString()}`;
}

export function resolveFilePathForSignedPreview(rootIndex: number, subpath: string): string {
    const cfg = loadDevFileExplorerConfig();
    const roots = cfg.roots;
    if (roots[rootIndex] === undefined) {
        throw new Error('ERR_VALIDATE_422: root_index tidak valid');
    }

    return resolveUnderRoot(roots[rootIndex]!.path, subpath, false);
}

export function isStreamableMediaPath(absolutePath: string): boolean {
    if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) {
        return false;
    }
    if (!isFileReadableByPolicy(absolutePath, loadDevFileExplorerConfig().allowedExtensions)) {
        return false;
    }
    const ext = extname(absolutePath).slice(1).toLowerCase();

    return streamableMediaMeta(ext) !== null;
}

export function dataList(): Record<string, unknown> {
    const cfg = loadDevFileExplorerConfig();
    const roots = cfg.roots.map((r, i) => ({
        index: i,
        label: r.label,
        path: r.path,
    }));

    return {
        roots,
        allowed_extensions: cfg.allowedExtensions,
        max_read_bytes: cfg.maxReadBytes,
        max_stream_bytes: cfg.maxStreamBytes,
        max_list_entries: cfg.maxListEntries,
        list_dotfiles: cfg.listDotfiles,
    };
}

export function browseList(params: Record<string, unknown>): Record<string, unknown> {
    const cfg = loadDevFileExplorerConfig();
    const rootIndex = Number(params.root_index ?? 0);
    const subpath = String(params.subpath ?? '');
    const roots = cfg.roots;
    if (roots[rootIndex] === undefined) {
        throw new Error('ERR_VALIDATE_422: root_index tidak valid atau belum ada root yang dikonfigurasi');
    }

    const dir = resolveUnderRoot(roots[rootIndex]!.path, subpath, true);
    let entries: string[];
    try {
        entries = readdirSync(dir);
    } catch {
        throw new Error('ERR_RUNTIME_500: Tidak dapat membaca direktori');
    }

    entries.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

    const items: Record<string, unknown>[] = [];
    let count = 0;
    let truncated = false;

    for (const name of entries) {
        if (name === '.' || name === '..') {
            continue;
        }
        if (!cfg.listDotfiles && name.startsWith('.')) {
            continue;
        }
        if (count >= cfg.maxListEntries) {
            truncated = true;
            break;
        }

        const full = join(dir, name);
        let st: ReturnType<typeof statSync>;
        try {
            st = statSync(full);
        } catch {
            continue;
        }
        const rel = joinSubpath(subpath, name);

        if (st.isDirectory()) {
            items.push({
                name,
                type: 'dir',
                subpath: rel,
                size: null,
                mtime: Math.floor(st.mtimeMs / 1000),
                readable: false,
            });
        } else {
            items.push({
                name,
                type: 'file',
                subpath: rel,
                size: st.size,
                mtime: Math.floor(st.mtimeMs / 1000),
                readable: isFileReadableByPolicy(full, cfg.allowedExtensions),
            });
        }
        count++;
    }

    return {
        root_index: rootIndex,
        subpath: normalizeSubpathString(subpath),
        entries: items,
        truncated,
    };
}

export function fileRead(params: Record<string, unknown>): Record<string, unknown> {
    const cfg = loadDevFileExplorerConfig();
    const rootIndex = Number(params.root_index ?? 0);
    const subpath = String(params.subpath ?? '');
    const roots = cfg.roots;
    if (roots[rootIndex] === undefined) {
        throw new Error('ERR_VALIDATE_422: root_index tidak valid atau belum ada root yang dikonfigurasi');
    }

    const file = resolveUnderRoot(roots[rootIndex]!.path, subpath, false);
    if (isSensitiveEnvFileName(file)) {
        throw new Error('ERR_RBAC_403: Berkas konfigurasi sensitif tidak dapat dibaca');
    }
    if (!isFileReadableByPolicy(file, cfg.allowedExtensions)) {
        throw new Error('ERR_VALIDATE_422: Ekstensi berkas tidak diizinkan untuk dibaca');
    }

    let size: number;
    try {
        size = statSync(file).size;
    } catch {
        throw new Error('ERR_VALIDATE_422: Bukan berkas atau tidak ditemukan');
    }

    const extLower = extname(file).slice(1).toLowerCase();
    const streamMeta = streamableMediaMeta(extLower);

    const publicBase =
        (process.env.FW_PUBLIC_BASE_URL ?? '').trim() ||
        `http://${process.env.FW_SERVER_HOST ?? '127.0.0.1'}:${process.env.FW_SERVER_PORT ?? '3002'}`;

    if (streamMeta !== null) {
        if (size > cfg.maxStreamBytes) {
            throw new Error(`ERR_VALIDATE_422: Berkas media terlalu besar (maks. ${String(cfg.maxStreamBytes)} byte)`);
        }

        const previewUrl = buildPublicPreviewUrl(publicBase, rootIndex, normalizeSubpathString(subpath), 15 * 60);

        return {
            subpath: normalizeSubpathString(subpath),
            name: basename(file),
            size,
            preview_kind: 'url',
            preview_url: previewUrl,
            mime_type: streamMeta.mime,
            media_type: streamMeta.media,
            content: null,
            content_base64: null,
        };
    }

    if (size > cfg.maxReadBytes) {
        throw new Error(`ERR_VALIDATE_422: Berkas terlalu besar (maks. ${String(cfg.maxReadBytes)} byte)`);
    }

    let raw: Buffer;
    try {
        raw = readFileSync(file);
    } catch {
        throw new Error('ERR_RUNTIME_500: Gagal membaca berkas');
    }

    let text = raw.toString('utf8');

    return {
        subpath: normalizeSubpathString(subpath),
        name: basename(file),
        size,
        preview_kind: 'text',
        mime_type: 'text/plain',
        content: text,
        content_base64: null,
        preview_url: null,
        media_type: null,
    };
}
