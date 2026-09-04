/**
 * Helper isolasi modul apps/mod — dipakai verify script + ESLint plugin.
 * Kontrak: .cursor/rules/fw/01-core.mdc §1
 */
import { readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
/** Akar monorepo. */
export const REPO_ROOT = resolve(SCRIPT_DIR, '..');
/** Path absolut apps/mod. */
export const MOD_ROOT = join(REPO_ROOT, 'apps', 'mod');

/** Daftar folder langsung di bawah apps/mod. */
export function listModuleDirs(modRoot = MOD_ROOT) {
    return readdirSync(modRoot, { withFileTypes: true })
        .filter((d) => d.isDirectory() && !d.name.startsWith('.'))
        .map((d) => d.name)
        .sort();
}

/** Owner modul dari path file absolut di bawah apps/mod. */
export function ownerFromFile(absFile, moduleDirs, modRoot = MOD_ROOT) {
    const rel = relative(modRoot, absFile);
    if (rel.startsWith('..') || rel === '') {
        return null;
    }
    const top = rel.split(sep)[0];
    return moduleDirs.includes(top) ? top : null;
}

/**
 * Resolve specifier impor ke nama folder modul target, atau null.
 * Mengerti `~modules/` (= apps/mod/) dan path relatif/absolut.
 */
export function resolveImportOwner(specifier, fromFile, moduleDirs, modRoot = MOD_ROOT) {
    let absTarget = null;

    if (specifier.startsWith('~modules/')) {
        absTarget = resolve(modRoot, specifier.slice('~modules/'.length));
    } else if (specifier.startsWith('.') || specifier.startsWith('/')) {
        absTarget = resolve(dirname(fromFile), specifier);
    } else {
        return null;
    }

    const rel = relative(modRoot, absTarget);
    if (rel.startsWith('..') || rel === '') {
        return null;
    }
    const top = rel.split(sep)[0];
    return moduleDirs.includes(top) ? top : null;
}

/**
 * Apakah impor dari owner → target melanggar isolasi.
 * Fitur → _shared OK; lainnya lintas folder dilarang.
 */
export function isCrossModuleImportViolation(owner, target) {
    if (!owner || !target || target === owner) {
        return false;
    }
    if (owner !== '_shared' && target === '_shared') {
        return false;
    }
    return true;
}

/** Pesan pelanggaran impor. */
export function crossModuleImportMessage(owner, target, specifier) {
    if (owner === '_shared') {
        return `Isolasi: _shared tidak boleh mengimpor modul fitur "${target}" ("${specifier}"). Pindahkan util ke _shared atau impor sebaliknya.`;
    }
    return `Isolasi: modul "${owner}" tidak boleh mengimpor "${target}" ("${specifier}"). Pakai _shared atau action di handler sendiri (01-core §1).`;
}

/** Pesan pelanggaran module('id') di Vue. */
export function foreignModuleCallMessage(owner, mid) {
    return `Isolasi: module('${mid}', …) di folder "${owner}" — wajib module_id "${owner}" atau const MODULE_ID (01-core §1).`;
}
