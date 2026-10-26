import axios from 'axios';
import { createRouter, createWebHistory } from 'vue-router';
import LoginPage from '@/pages/LoginPage.vue';
import AppShell from '@/pages/AppShell.vue';
import { useAuthStore } from '@/stores/auth';
import { buildFwModuleRoutes } from '@/router/fwModuleRoutes';
import { connectFwRealtime } from '@/composables/useFwRealtime';
import { useFwChatTypingStore } from '@/stores/fwChatTyping';
import { consumeAllowRootApp, markAllowRootApp } from '@/utils/fwAllowRootApp';

const routes = [
    {
        path: '/login',
        name: 'login',
        component: LoginPage,
        meta: { public: true },
    },
    {
        path: '/front/:halaman?',
        name: 'front',
        component: () => import('@/pages/FrontPortalPage.vue'),
        meta: { public: true },
    },
    ...buildFwModuleRoutes(),
    {
        path: '/',
        name: 'app',
        component: AppShell,
        meta: { requiresAuth: true },
    },
    {
        path: '/:pathMatch(.*)*',
        redirect: '/',
    },
];

/** true: `/` selalu portal publik. Sesi dicek hanya saat membuka `/login`. */
const usePublicPage = String(import.meta.env.USE_PUBLIC_PAGE ?? '').trim().toLowerCase() === 'true';

/** Sekali pakai: navigasi ke `/` ini boleh masuk aplikasi setelah cek sesi di login. */
let allowRootApp = false;

const router = createRouter({
    history: createWebHistory(import.meta.env.BASE_URL),
    routes,
});

router.beforeEach(async (to, from, next) => {
    const auth = useAuthStore();

    // Restore headers when token exists (setelah refresh/restore dari persist)
    if (auth.token) {
        axios.defaults.headers.common.Authorization = `Bearer ${auth.token}`;
    }
    if (auth.session_id) {
        axios.defaults.headers.common['X-Session-Id'] = auth.session_id;
    }

    if (to.name === 'login') {
        if (usePublicPage && !auth.isLoggedIn) {
            const restored = await auth.tryRestoreSession();
            if (!restored) return next();
        }
        if (auth.isLoggedIn) {
            if (usePublicPage) {
                allowRootApp = true;
                markAllowRootApp();
            }
            return next({ name: 'app' });
        }
        return next();
    }

    if (usePublicPage && to.name === 'app') {
        /** Dari login, flag in-memory, atau sessionStorage (reload switch-group / demo). */
        const masukDariLogin =
            allowRootApp || consumeAllowRootApp() || from.name === 'login';
        allowRootApp = false;
        if (!masukDariLogin) {
            return next({ name: 'front', replace: true });
        }
    }

    if (!usePublicPage && to.name === 'front') {
        if (!auth.isLoggedIn) {
            const restored = await auth.tryRestoreSession();
            if (!restored) {
                return next({ name: 'login' });
            }
        }
        return next({ name: 'app' });
    }

    if (to.meta.requiresAuth && !auth.isLoggedIn) {
        const restored = await auth.tryRestoreSession();
        if (!restored) {
            return next({ name: 'login' });
        }
    }

    if (auth.isLoggedIn && !auth.isLoaded && to.meta.requiresAuth) {
        try {
            await auth.boot();
            void connectFwRealtime();
            useFwChatTypingStore().ensureListening();
        } catch (e) {
            const status = axios.isAxiosError(e) ? e.response?.status : null;
            if (status === 401 || status === 403) {
                auth.clearClientSession();

                return next({ name: 'login' });
            }
            throw e;
        }
    }

    return next();
});

export default router;

