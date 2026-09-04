import axios from 'axios';
import { createRouter, createWebHistory } from 'vue-router';
import LoginPage from '@/pages/LoginPage.vue';
import AppShell from '@/pages/AppShell.vue';
import { useAuthStore } from '@/stores/auth';
import { buildFwModuleRoutes } from '@/router/fwModuleRoutes';
import { connectFwRealtime } from '@/composables/useFwRealtime';
import { useFwChatTypingStore } from '@/stores/fwChatTyping';

const routes = [
    {
        path: '/login',
        name: 'login',
        component: LoginPage,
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

    if (to.meta.public && auth.isLoggedIn && to.name === 'login') {
        return next({ name: 'app' });
    }

    return next();
});

export default router;

