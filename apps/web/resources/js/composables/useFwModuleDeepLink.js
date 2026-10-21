/**
 * Deep link & path modul FW — buka tab dari URL.
 * Query: `?m=module-id|slug` · path cantik · `/m/{slug|module_id}` · meta.route_path di boot.
 * VITE_FW_MODULE_PATH_BY_ID=true → segmen `/m/…` memakai module_id (bukan slug).
 */

import { useModuleIdInPublicPath } from '@/utils/fwModulePathMode';

/** Prefix path dinamis — fallback bila path cantik tidak terdaftar. */
export const FW_DYNAMIC_MODULE_PATH_PREFIX = '/m/';

/** Path cantik modul — aktif di dev dan production (deep link + vue-router). */
const MODULE_ID_TO_ROUTE_PATH_MAP = {
    'dev-user-groups': '/dev/user-groups',
    'dev-modules': '/dev/modules',
    'dev-module-user': '/dev/module-user',
    'dev-user-otoritas': '/dev/user-otoritas',
    'dev-db-explorer': '/dev/db-explorer',
    'dev-backup-db': '/dev/backup-db',
    'dev-file-explorer': '/dev/file-explorer',
    'dev-sample-main': '/dev/sample-main',
    'dev-sample-customer': '/dev/sample-customer',
    'dev-sample-cutord': '/dev/sample-cutord',
    'dev-sample-cutord-local': '/dev/sample-cutord-local',
    'code-module': '/dev/code-module',
    'doc-teknis': '/dev/doc-teknis',
    dashboard: '/app/dashboard',
    'konfigurasi-tampilan': '/settings/tampilan',
    'fw-chat': '/fw/chat',
    'fw-berita': '/fw/berita',
    'fw-inbox-message': '/fw/inbox',
    'fw-notifikasi': '/fw/notifikasi',
    'fw-my-profile': '/fw/profile',
    'log-user-activity': '/fw/log-activity',
};

/** Registri path kanonik aktif. */
export const MODULE_ID_TO_ROUTE_PATH = MODULE_ID_TO_ROUTE_PATH_MAP;

/** Alias path tambahan → module_id (beberapa URL boleh ke modul yang sama). */
const ROUTE_PATH_ALIASES = {};

/** Bangun peta path → module_id dari registri + alias. */
function buildRoutePathToModuleId() {
    const map = { ...ROUTE_PATH_ALIASES };
    for (const [moduleId, path] of Object.entries(MODULE_ID_TO_ROUTE_PATH)) {
        if (path) {
            map[path] = moduleId;
        }
    }
    return map;
}

/** Alias path → module_id (termasuk path kanonik dev). */
export const ROUTE_PATH_TO_MODULE_ID = buildRoutePathToModuleId();

/** Path statis vue-router — kosong di production (hanya `/m/:moduleId`). */
export const FW_MODULE_ROUTE_PATHS = Object.keys(ROUTE_PATH_TO_MODULE_ID);

/** Normalisasi path (leading slash, tanpa trailing slash). */
export function normalizeRoutePath(raw) {
    if (raw == null || raw === '') return '';
    let p = String(raw).trim();
    if (!p.startsWith('/')) p = `/${p}`;
    if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
    return p;
}

/**
 * Path fallback `/m/{slug|module_id}` untuk modul tanpa entri kanonik.
 * @param {string} moduleId
 * @param {string|null} [slug]
 */
export function defaultRoutePathForModuleId(moduleId, slug = null) {
    const id = String(moduleId ?? '').trim();
    if (!id) return null;
    /** Dev: pakai nama modul; produksi default: slug opaque bila ada. */
    const seg =
        useModuleIdInPublicPath() || slug == null || String(slug).trim() === ''
            ? id
            : String(slug).trim();
    return `${FW_DYNAMIC_MODULE_PATH_PREFIX}${seg}`;
}

/** Salin field modul untuk openModule (selaras useMenuTree). */
function buildTreeLeafMod(node) {
    return {
        module_id: node.module_id,
        slug: node.slug ?? null,
        module: node.module,
        name: node.name,
        description: node.description,
        menu: node.menu,
        icon: node.icon,
        onview: node.onview,
        active: node.active,
        onmenu: node.onmenu,
        sort_order: node.sort_order,
        meta: node.meta,
    };
}

/** Cari node mentah di pohon (rekursif) by module_id atau slug. */
function findRawModuleNode(nodes, ref) {
    const key = String(ref ?? '').trim();
    if (!Array.isArray(nodes) || !key) return null;
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        const mid = node.module_id != null ? String(node.module_id) : '';
        const slug = node.slug != null ? String(node.slug).trim() : '';
        if (mid === key || (slug && slug === key)) {
            return node;
        }
        const inChild = findRawModuleNode(node.children, key);
        if (inChild) return inChild;
    }
    return null;
}

/** Cari modul di pohon boot (children rekursif) — by module_id atau slug. */
export function findModuleNode(nodes, moduleId) {
    const raw = findRawModuleNode(nodes, moduleId);
    return raw ? buildTreeLeafMod(raw) : null;
}

/**
 * Normalisasi referensi URL (module_id atau slug) → module_id kanonik.
 * @returns {string|null}
 */
export function canonicalizeModuleRef(modulesTree, ref) {
    const key = String(ref ?? '').trim();
    if (!key) return null;

    const raw = findRawModuleNode(modulesTree, key);
    if (raw?.module_id) {
        return String(raw.module_id);
    }

    if (import.meta.env.DEV && MODULE_ID_TO_ROUTE_PATH[key]) {
        return key;
    }

    return null;
}

/**
 * Path URL untuk module_id (dev: meta boot + registri; production: selalu `/m/…`).
 * @param {object[]} modulesTree
 * @param {string} moduleId
 */
export function getRoutePathForModuleId(modulesTree, moduleId) {
    if (!moduleId) return null;

    const leaf = findRawModuleNode(modulesTree, moduleId);
    const slug = leaf?.slug != null ? String(leaf.slug).trim() : '';

    /** Paksa `/m/{module_id}` — abaikan path cantik & slug. */
    if (useModuleIdInPublicPath()) {
        return defaultRoutePathForModuleId(moduleId, null);
    }

    if (import.meta.env.DEV) {
        const walk = (nodes) => {
            if (!Array.isArray(nodes)) return null;
            for (const node of nodes) {
                if (node?.module_id === moduleId) {
                    const metaPath = node?.meta?.route_path ?? node?.meta?.routePath;
                    if (metaPath) return normalizeRoutePath(metaPath);
                }
                const childHit = walk(node?.children);
                if (childHit) return childHit;
            }
            return null;
        };

        const fromTree = walk(modulesTree);
        if (fromTree) return fromTree;

        const fromRegistry = MODULE_ID_TO_ROUTE_PATH[moduleId];
        if (fromRegistry) return fromRegistry;
    }

    return defaultRoutePathForModuleId(moduleId, slug || null);
}

/**
 * Resolve referensi modul dari query router (module_id atau slug mentah).
 * Pemanggil harus `canonicalizeModuleRef` bila punya pohon boot.
 * @returns {string|null}
 */
export function resolveModuleIdFromQuery(query) {
    if (!query || typeof query !== 'object') return null;

    const direct = query.m ?? query.module ?? query.module_id ?? query.slug;
    if (direct != null && String(direct).trim() !== '') {
        return String(direct).trim();
    }

    const routeKey = query.route ?? query.path;
    if (routeKey == null || String(routeKey).trim() === '') return null;

    const path = normalizeRoutePath(routeKey);
    return ROUTE_PATH_TO_MODULE_ID[path] ?? null;
}

/**
 * Resolve dari segmen `/m/{slug|module_id}` (vue-router params) → module_id.
 * @param {object[]|null} modulesTree
 * @param {string} moduleIdOrSlug
 */
function resolveModuleIdFromDynamicPath(modulesTree, moduleIdOrSlug) {
    const id = String(moduleIdOrSlug ?? '').trim();
    if (!id || id.includes('/')) return null;
    if (Array.isArray(modulesTree) && modulesTree.length > 0) {
        return canonicalizeModuleRef(modulesTree, id);
    }
    if (import.meta.env.DEV && MODULE_ID_TO_ROUTE_PATH[id]) return id;
    return id;
}

/**
 * Cari module_id dari path (dev: meta boot + registri; production: hanya `/m/…`).
 * @param {object[]|null} modulesTree pohon boot; boleh null untuk registri saja
 * @param {string} path
 */
export function findModuleIdByRoutePath(modulesTree, path) {
    const normalized = normalizeRoutePath(path);
    if (!normalized) return null;

    if (import.meta.env.DEV) {
        const walk = (nodes) => {
            if (!Array.isArray(nodes)) return null;
            for (const node of nodes) {
                const metaPath = node?.meta?.route_path ?? node?.meta?.routePath;
                if (metaPath && normalizeRoutePath(metaPath) === normalized && node.module_id) {
                    return node.module_id;
                }
                const childHit = walk(node?.children);
                if (childHit) return childHit;
            }
            return null;
        };

        if (Array.isArray(modulesTree) && modulesTree.length > 0) {
            const fromTree = walk(modulesTree);
            if (fromTree) return fromTree;
        }

        const fromRegistry = ROUTE_PATH_TO_MODULE_ID[normalized];
        if (fromRegistry) return fromRegistry;
    }

    if (normalized.startsWith(FW_DYNAMIC_MODULE_PATH_PREFIX)) {
        const dynamicId = normalized.slice(FW_DYNAMIC_MODULE_PATH_PREFIX.length);
        return resolveModuleIdFromDynamicPath(modulesTree, dynamicId);
    }

    return null;
}

/**
 * Resolve module_id dari pathname + query + params router (untuk vue-router).
 * @param {object} [routeParams] mis. `{ moduleId }` dari `/m/:moduleId`
 */
export function resolveModuleIdFromLocation(query, pathname, modulesTree, routeParams = null) {
    const fromQuery = resolveModuleIdFromQuery(query);
    if (fromQuery) {
        const canon = canonicalizeModuleRef(modulesTree, fromQuery);
        if (canon) return canon;
        /** Fallback: query module_id saat pohon belum siap / modul belum di boot. */
        if (import.meta.env.DEV && MODULE_ID_TO_ROUTE_PATH[fromQuery]) return fromQuery;
    }

    const paramId = routeParams?.moduleId;
    if (paramId != null && String(paramId).trim() !== '') {
        const fromDynamic = resolveModuleIdFromDynamicPath(modulesTree, paramId);
        if (fromDynamic) return fromDynamic;
    }

    const path = normalizeRoutePath(pathname);
    if (!path || path === '/') return null;

    return findModuleIdByRoutePath(modulesTree, path);
}

/**
 * Buka modul dari query/path jika user punya modul di boot.
 * @returns {boolean} true jika openModule dipanggil
 */
export async function openModuleFromRouteQuery(
    query,
    modulesTree,
    modulesStore,
    pathname = '/',
    routeParams = null,
) {
    const moduleId = resolveModuleIdFromLocation(query, pathname, modulesTree, routeParams);
    if (!moduleId) return false;

    const mod = findModuleNode(modulesTree, moduleId);
    if (!mod) return false;

    await modulesStore.openModule(mod, false, null, false);
    return true;
}

/**
 * Perbarui URL browser ke path modul (bookmark / refresh).
 * @param {import('vue-router').Router} router
 * @param {string|null} moduleId null = kembali ke home shell
 * @param {object[]} modulesTree
 */
export function syncBrowserPathForModule(router, moduleId, modulesTree) {
    const targetPath = moduleId ? getRoutePathForModuleId(modulesTree, moduleId) : '/';
    if (!targetPath) return;

    const current = router.currentRoute.value;
    if (current.path === targetPath && (moduleId || Object.keys(current.query).length === 0)) {
        return;
    }

    router.replace({ path: targetPath });
}
