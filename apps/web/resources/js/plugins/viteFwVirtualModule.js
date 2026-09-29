import fs from 'node:fs';
import path from 'node:path';
import { filterModuleIdsForProduction } from '../utils/fwProdModuleExclude.js';

/** ID virtual untuk registry loader komponen modul (tanpa path file di bundle). */
const INDEX_ID = 'virtual:fw-module-index';
/** Prefix modul virtual — dipasangkan dengan `loadFwModuleComponent`. */
const MODULE_PREFIX = 'virtual:fw-module/';

/** Prefix internal Rollup/Vite untuk modul virtual. */
const RESOLVED_INDEX = `\0${INDEX_ID}`;
/** Prefix internal untuk entry modul virtual per `module_id`. */
const RESOLVED_MODULE_PREFIX = `\0${MODULE_PREFIX}`;

/** Daftar `module_id` yang punya `{module_id}.vue` di `apps/mod/`. */
function listModuleIds(repoRoot) {
    const modDir = path.join(repoRoot, 'apps', 'mod');
    if (!fs.existsSync(modDir)) {
        return [];
    }

    return fs
        .readdirSync(modDir)
        .filter((name) => {
            if (name.startsWith('_')) {
                return false;
            }
            const dir = path.join(modDir, name);
            if (!fs.statSync(dir).isDirectory()) {
                return false;
            }
            return fs.existsSync(path.join(dir, `${name}.vue`));
        })
        .sort();
}

/**
 * Plugin Vite: lazy-load modul Vue lewat ID virtual, bukan path `apps/mod/.../*.vue` di bundle.
 * @param {string} repoRoot — akar monorepo (folder `apps/mod/`).
 * @param {string} mode — mode Vite (`production` / `development`).
 */
export function viteFwVirtualModule(repoRoot, mode) {
    /** Cache daftar modul saat config/build. */
    let moduleIds = [];

    return {
        name: 'fw-virtual-module',
        enforce: 'pre',
        config() {
            const all = listModuleIds(repoRoot);
            moduleIds = filterModuleIdsForProduction(all, mode === 'production');
        },
        /** Dev: modul baru/dihapus di apps/mod terdeteksi tanpa restart Vite (daftar dihitung ulang + reload). */
        configureServer(server) {
            const modDir = path.join(repoRoot, 'apps', 'mod');
            server.watcher.add(modDir);

            /** True bila path = apps/mod/{id}/{id}.vue (file utama modul). */
            const isModuleEntry = (file) => {
                const rel = path.relative(modDir, file).split(path.sep);
                return rel.length === 2 && !rel[0].startsWith('_') && rel[1] === `${rel[0]}.vue`;
            };

            /** Hitung ulang daftar modul, invalidasi registry, lalu muat ulang browser. */
            const refreshIndex = (file) => {
                if (!isModuleEntry(file)) {
                    return;
                }
                moduleIds = filterModuleIdsForProduction(listModuleIds(repoRoot), false);
                const mod = server.moduleGraph.getModuleById(RESOLVED_INDEX);
                if (mod) {
                    server.moduleGraph.invalidateModule(mod);
                }
                server.ws.send({ type: 'full-reload' });
            };

            server.watcher.on('add', refreshIndex);
            server.watcher.on('unlink', refreshIndex);
        },
        resolveId(id) {
            if (id === INDEX_ID) {
                return RESOLVED_INDEX;
            }
            if (id.startsWith(MODULE_PREFIX)) {
                return RESOLVED_MODULE_PREFIX + id.slice(MODULE_PREFIX.length);
            }
            return null;
        },
        load(id) {
            if (id === RESOLVED_INDEX) {
                const cases = moduleIds
                    .map(
                        (moduleId) =>
                            `        case ${JSON.stringify(moduleId)}: return import(${JSON.stringify(`${MODULE_PREFIX}${moduleId}`)});`,
                    )
                    .join('\n');

                return `
export async function loadFwModuleComponent(moduleId) {
    switch (moduleId) {
${cases}
        default: throw new Error('Modul tidak ditemukan: ' + moduleId);
    }
}
`;
            }

            if (!id.startsWith(RESOLVED_MODULE_PREFIX)) {
                return null;
            }

            const moduleId = id.slice(RESOLVED_MODULE_PREFIX.length);
            if (!/^[\w-]+$/.test(moduleId) || !moduleIds.includes(moduleId)) {
                this.error(`Modul virtual tidak dikenal: ${moduleId}`);
            }

            const vuePath = path.join(repoRoot, 'apps', 'mod', moduleId, `${moduleId}.vue`);
            return `export { default } from ${JSON.stringify(vuePath)}`;
        },
    };
}
