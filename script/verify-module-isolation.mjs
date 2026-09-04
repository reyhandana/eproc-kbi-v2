#!/usr/bin/env node
/**
 * Verifikasi isolasi folder modul (01-core §1).
 *
 * Gagal jika:
 * 1. File di apps/mod/{id}/ mengimpor apps/mod/{idLain}/ (id ≠ idLain; keduanya bukan _shared)
 * 2. File di apps/mod/_shared/ mengimpor apps/mod/{modul_fitur}/
 * 3. Di .vue di bawah apps/mod/{id}/, pemanggilan module('literal') dengan literal ≠ {id}
 *
 * Catatan: module(MODULE_ID, …) / module(mod, …) dengan variabel tidak dicek
 * (hanya string literal). Alias ~modules/ = apps/mod/.
 *
 * Usage: node script/verify-module-isolation.mjs
 * Pelengkap ESLint: npm run lint:modules
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import {
    MOD_ROOT,
    REPO_ROOT,
    crossModuleImportMessage,
    foreignModuleCallMessage,
    isCrossModuleImportViolation,
    listModuleDirs,
    ownerFromFile,
    resolveImportOwner,
} from './fw-module-isolation-lib.mjs';

/** Ekstensi sumber yang dipindai. */
const SOURCE_EXT = new Set(['.ts', '.js', '.mjs', '.cjs', '.vue']);

/** Walk rekursif file sumber. */
function walkSources(dir, out = []) {
    for (const ent of readdirSync(dir, { withFileTypes: true })) {
        if (ent.name.startsWith('.')) {
            continue;
        }
        const abs = join(dir, ent.name);
        if (ent.isDirectory()) {
            walkSources(abs, out);
            continue;
        }
        const dot = ent.name.lastIndexOf('.');
        if (dot < 0) {
            continue;
        }
        const ext = ent.name.slice(dot).toLowerCase();
        if (SOURCE_EXT.has(ext)) {
            out.push(abs);
        }
    }
    return out;
}

/** Specifier impor dari konten file (from / import() / dynamic import). */
function extractImportSpecifiers(content) {
    const specs = [];
    const re =
        /(?:import\s*(?:type\s+)?(?:[\s\S]*?\sfrom\s*)?|export\s+(?:type\s+)?[\s\S]*?\sfrom\s*|import\s*\()\s*['"]([^'"]+)['"]/g;
    let m;
    while ((m = re.exec(content)) !== null) {
        specs.push(m[1]);
    }
    return specs;
}

/** Literal module('id' / "id" / `id`) di Vue (bukan variabel). */
function extractModuleLiteralIds(content) {
    const ids = [];
    const re = /\bmodule\s*\(\s*(['"`])([a-z][a-z0-9]*(?:-[a-z0-9]+)*)\1/g;
    let m;
    while ((m = re.exec(content)) !== null) {
        ids.push(m[2]);
    }
    return ids;
}

const moduleDirs = listModuleDirs();
if (!moduleDirs.includes('_shared')) {
    console.error('ERROR: apps/mod/_shared tidak ditemukan');
    process.exit(1);
}

const files = walkSources(MOD_ROOT);
const violations = [];

for (const file of files) {
    const owner = ownerFromFile(file, moduleDirs);
    if (!owner) {
        continue;
    }

    let content;
    try {
        content = readFileSync(file, 'utf8');
    } catch {
        continue;
    }

    const relFile = relative(REPO_ROOT, file);

    for (const spec of extractImportSpecifiers(content)) {
        const target = resolveImportOwner(spec, file, moduleDirs);
        if (!isCrossModuleImportViolation(owner, target)) {
            continue;
        }
        violations.push({
            kind: 'import',
            file: relFile,
            detail: crossModuleImportMessage(owner, target, spec),
        });
    }

    if (owner !== '_shared' && file.endsWith('.vue')) {
        for (const mid of extractModuleLiteralIds(content)) {
            if (mid !== owner) {
                violations.push({
                    kind: 'module_call',
                    file: relFile,
                    detail: foreignModuleCallMessage(owner, mid),
                });
            }
        }
    }
}

if (violations.length > 0) {
    console.error('ERROR: pelanggaran isolasi modul (01-core §1):\n');
    for (const v of violations) {
        console.error(`  [${v.kind}] ${v.file}`);
        console.error(`           ${v.detail}\n`);
    }
    console.error(`Total: ${violations.length} pelanggaran`);
    process.exit(1);
}

console.log(
    `OK: isolasi modul — ${files.length} file dipindai, ${moduleDirs.length} folder di apps/mod (termasuk _shared)`,
);
