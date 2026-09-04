import AppShell from '@/pages/AppShell.vue';
import { FW_MODULE_ROUTE_PATHS } from '@/composables/useFwModuleDeepLink';

/**
 * Route path modul — path cantik + `/m/:moduleId` (slug atau module_id; dev dan production).
 */
export function buildFwModuleRoutes() {
    const staticRoutes = FW_MODULE_ROUTE_PATHS.map((path) => ({
        path,
        name: `fw-mod${path.replace(/\//g, '-')}`,
        component: AppShell,
        meta: { requiresAuth: true, fwModuleRoute: path },
    }));

    return [
        ...staticRoutes,
        {
            /** Param boleh slug opaque atau module_id (fallback). */
            path: '/m/:moduleId',
            name: 'fw-mod-dynamic',
            component: AppShell,
            meta: { requiresAuth: true, fwModuleDynamic: true },
        },
    ];
}
