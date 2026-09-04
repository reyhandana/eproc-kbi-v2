import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { getRepoRootFromHere } from '../_shared/repoRoot.js';

const BINARY_EXTENSIONS = new Set([
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'ico',
    'woff',
    'woff2',
    'ttf',
    'eot',
    'pdf',
    'zip',
]);

export function assertValidModuleId(moduleId: string): void {
    if (moduleId === '' || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(moduleId)) {
        throw new Error('ERR_VALIDATE_422: module_id must be kebab-case (huruf kecil, angka, tanda hubung)');
    }
}

function mapRelativePath(relative: string, sourceModuleId: string, newModuleId: string): string {
    const parts = relative.split('/').filter((p) => p !== '');
    const fileName = parts.pop() ?? '';
    const mappedFile = fileName.replaceAll(sourceModuleId, newModuleId);
    const mappedParts = parts.map((seg) => seg.replaceAll(sourceModuleId, newModuleId));
    mappedParts.push(mappedFile);

    return mappedParts.join('/');
}

export function transformFileContent(
    content: string,
    sourceModuleId: string,
    newModuleId: string,
    sourcePascal: string,
    newPascal: string,
): string {
    if (sourceModuleId === newModuleId && sourcePascal === newPascal) {
        return content;
    }

    let out = content;

    out = out.replaceAll(`class ${sourcePascal}Module`, `class ${newPascal}Module`);
    out = out.replaceAll(`namespace Modules\\${sourcePascal};`, `namespace Modules\\${newPascal};`);
    out = out.replaceAll(`Modules\\${sourcePascal}\\`, `Modules\\${newPascal}\\`);

    for (const suffix of ['ActionEdit', 'Edit']) {
        out = out.replaceAll(`${sourcePascal}${suffix}`, `${newPascal}${suffix}`);
    }

    out = out.replace(new RegExp(`\\b${escapeRegExp(sourcePascal)}\\b`, 'gu'), newPascal);

    const qId = escapeRegExp(sourceModuleId);
    out = out.replace(new RegExp(`(?<![A-Za-z0-9])${qId}-(?=[A-Za-z0-9_])`, 'gu'), `${newModuleId}-`);
    out = out.replaceAll(`module-${sourceModuleId}`, `module-${newModuleId}`);
    out = out.replaceAll(`'${sourceModuleId}'`, `'${newModuleId}'`);
    out = out.replaceAll(`"${sourceModuleId}"`, `"${newModuleId}"`);
    out = out.replaceAll(`apps/mod/${sourceModuleId}/`, `apps/mod/${newModuleId}/`);
    out = out.replaceAll(`modules/${sourceModuleId}/`, `modules/${newModuleId}/`);
    out = out.replaceAll(`~modules/${sourceModuleId}/`, `~modules/${newModuleId}/`);
    out = out.replace(new RegExp(`\\.${qId}(?![A-Za-z0-9-])`, 'gu'), `.${newModuleId}`);
    out = out.replace(new RegExp(`#${qId}(?![A-Za-z0-9-])`, 'gu'), `#${newModuleId}`);

    const sourceSnake = sourceModuleId.replace(/-/g, '_');
    const newSnake = newModuleId.replace(/-/g, '_');
    if (sourceSnake !== newSnake) {
        out = out.replace(new RegExp(`\\b${escapeRegExp(sourceSnake)}\\b`, 'gu'), newSnake);
    }

    out = out.replace(new RegExp(`(?<![A-Za-z0-9-])${qId}(?![A-Za-z0-9-])`, 'gu'), newModuleId);

    return out;
}

function escapeRegExp(s: string): string {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function walkMeta(
    meta: Record<string, unknown>,
    sourceModuleId: string,
    newModuleId: string,
    sourcePascal: string,
    newPascal: string,
): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(meta)) {
        const newKey =
            typeof k === 'string' ? transformScalarString(k, sourceModuleId, newModuleId, sourcePascal, newPascal) : k;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
            out[newKey] = walkMeta(v as Record<string, unknown>, sourceModuleId, newModuleId, sourcePascal, newPascal);
        } else if (typeof v === 'string') {
            out[newKey] = transformScalarString(v, sourceModuleId, newModuleId, sourcePascal, newPascal);
        } else {
            out[newKey] = v;
        }
    }

    return out;
}

export function transformMeta(
    meta: Record<string, unknown> | null | undefined,
    sourceModuleId: string,
    newModuleId: string,
    sourcePascal: string,
    newPascal: string,
): Record<string, unknown> | null {
    if (meta === null || meta === undefined || Object.keys(meta).length === 0) {
        return meta ?? null;
    }

    return walkMeta(meta, sourceModuleId, newModuleId, sourcePascal, newPascal);
}

function transformScalarString(
    value: string,
    sourceModuleId: string,
    newModuleId: string,
    sourcePascal: string,
    newPascal: string,
): string {
    return transformFileContent(value, sourceModuleId, newModuleId, sourcePascal, newPascal);
}

/** Salin pohon folder sumber ke tujuan (mirror `ModuleFolderCopyService::copyModuleFolder`). */
export function copyModuleFolder(
    modulesBase: string,
    sourceModuleId: string,
    newModuleId: string,
    sourcePascal: string,
    newPascal: string,
): void {
    assertValidModuleId(sourceModuleId);
    assertValidModuleId(newModuleId);
    if (sourceModuleId === newModuleId) {
        throw new Error('ERR_VALIDATE_422: source and target module_id must differ');
    }

    const sourceDir = join(modulesBase, sourceModuleId);
    const destDir = join(modulesBase, newModuleId);

    if (!existsSync(sourceDir) || !statSync(sourceDir).isDirectory()) {
        throw new Error(`ERR_VALIDATE_422: Folder modul sumber tidak ditemukan: apps/mod/${sourceModuleId}/`);
    }
    if (existsSync(destDir)) {
        throw new Error(`ERR_VALIDATE_422: Folder modul tujuan sudah ada: apps/mod/${newModuleId}/`);
    }

    const walk = (src: string): void => {
        for (const name of readdirSync(src)) {
            const full = join(src, name);
            const relFromSourceRoot = full.slice(sourceDir.length + 1).replace(/\\/g, '/');
            const mapped = mapRelativePath(relFromSourceRoot, sourceModuleId, newModuleId);
            const dstPath = join(destDir, mapped);
            const st = statSync(full);
            if (st.isDirectory()) {
                mkdirSync(dstPath, { recursive: true });
                walk(full);
            } else {
                mkdirSync(dirname(dstPath), { recursive: true });
                const ext = (full.split('.').pop() ?? '').toLowerCase();
                if (BINARY_EXTENSIONS.has(ext)) {
                    copyFileSync(full, dstPath);
                } else {
                    const raw = readFileSync(full, 'utf8');
                    writeFileSync(dstPath, transformFileContent(raw, sourceModuleId, newModuleId, sourcePascal, newPascal), 'utf8');
                }
            }
        }
    };

    mkdirSync(destDir, { recursive: true });
    walk(sourceDir);
}

export function deleteModuleFolder(modulesBase: string, moduleId: string): void {
    assertValidModuleId(moduleId);
    const dir = join(modulesBase, moduleId);
    if (existsSync(dir) && statSync(dir).isDirectory()) {
        rmSync(dir, { recursive: true, force: true });
    }
}

/** Folder sumber modul (`apps/mod/`) — selaras `resolveModulesSourceRoot` di API. */
export function modulesBasePath(): string {
    const repoRoot = getRepoRootFromHere();
    const raw = process.env.FW_MODULES_ROOT?.trim();
    if (raw !== undefined && raw !== '') {
        return isAbsolute(raw) ? resolve(raw) : resolve(repoRoot, raw);
    }

    return join(repoRoot, 'apps', 'mod');
}
