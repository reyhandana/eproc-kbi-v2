import { defineStore } from 'pinia';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import { decryptPayload, encryptPayload, unwrapApiBody } from '@/utils/crypto';
import { disconnectFwRealtime } from '@/composables/useFwRealtime';
import { useFwChatTypingStore } from '@/stores/fwChatTyping';
import { markAllowRootApp } from '@/utils/fwAllowRootApp';

/** Mode persistensi login — diset dari halaman login sebelum `login()`. */
export const AUTH_PERSIST_MODE_KEY = 'fw-auth-persist-mode';

/** Production: access token hanya di memori; refresh via cookie HttpOnly. */
const AUTH_PERSIST_PICK = import.meta.env.PROD ? ['session_id'] : ['token', 'session_id', 'user'];

/**
 * localStorage vs sessionStorage untuk Pinia persist.
 * - `local`: tetap masuk setelah menutup browser (Ingat login).
 * - `session`: sesi hilang saat tab/browser ditutup.
 */
const authPersistStorage = {
    getItem(key) {
        const mode = sessionStorage.getItem(AUTH_PERSIST_MODE_KEY);
        if (mode === 'session') {
            return sessionStorage.getItem(key);
        }
        if (mode === 'local') {
            return localStorage.getItem(key);
        }

        return localStorage.getItem(key) ?? sessionStorage.getItem(key);
    },
    setItem(key, value) {
        const mode = sessionStorage.getItem(AUTH_PERSIST_MODE_KEY);
        const useSession = mode === 'session';
        const target = useSession ? sessionStorage : localStorage;
        const other = useSession ? localStorage : sessionStorage;
        other.removeItem(key);
        target.setItem(key, value);
    },
    removeItem(key) {
        sessionStorage.removeItem(key);
        localStorage.removeItem(key);
    },
};

/** Flatten pohon/list modul boot → map module_id → slug. */
function buildModuleSlugById(modules) {
    const map = {};
    const walk = (nodes) => {
        if (!Array.isArray(nodes)) {
            return;
        }
        for (const node of nodes) {
            if (!node || typeof node !== 'object') {
                continue;
            }
            const mid = node.module_id != null ? String(node.module_id) : '';
            const slug = node.slug != null ? String(node.slug).trim() : '';
            if (mid && slug) {
                map[mid] = slug;
            }
            if (Array.isArray(node.children) && node.children.length > 0) {
                walk(node.children);
            }
        }
    };
    walk(modules);
    return map;
}

export const useAuthStore = defineStore('auth', {
    state: () => ({
        user: null,
        token: null,
        session_id: null,
        modules: [],
        permissions: [],
        /** Map module_id → slug untuk URL dispatcher (dari pohon boot). */
        moduleSlugById: {},
        config: {},
        /** Transport realtime SSE/WS — dari boot (`FW_REALTIME_*`). */
        realtime: { enabled: false, sse: false, ws: false, path: 'rt' },
        /** Grup RBAC milik user (dari boot). */
        groups: [],
        /** `fw_sessions.group_id` efektif — hak menu & API memakai grup ini + override per-user. */
        active_group_id: null,
        /** Konteks domain: instansi/jabatan/organisasi dari user_jabatan (boot). */
        user_context: null,
        /**
         * Mode demo dari boot: `{ mode_enabled, is_demo_account, impersonating, personas[] }`.
         * Null bila server belum mengirim (FW lama).
         */
        demo: null,
        isLoaded: false,
    }),
    getters: {
        isLoggedIn: (state) => !!state.token,
        isAdmin: (state) => !!state.user?.isadmin,
        /** Akun demo + FW_DEMO_MODE — boleh pilih persona di menu profil. */
        isDemoAccount: (state) => Boolean(state.demo?.is_demo_account && state.demo?.mode_enabled),
        /** Sedang impersonating persona. */
        isDemoImpersonating: (state) => Boolean(state.demo?.impersonating),
        /** Daftar persona aktif untuk menu profil. */
        demoPersonas: (state) => (Array.isArray(state.demo?.personas) ? state.demo.personas : []),
    },
    actions: {
        async login(username, password, captcha = null) {
            const inner = { username, password };
            if (captcha?.token) {
                inner.captcha_token = captcha.token;
                inner.captcha_answer = captcha.answer ?? '';
            }

            const useEncrypt = import.meta.env.VITE_ENCRYPT === 'true';
            let body;
            if (useEncrypt) {
                const payload = await encryptPayload(inner);
                body = {
                    _e: 1,
                    _t: Date.now(),
                    _r: uuidv4(),
                    payload,
                };
            } else {
                body = {
                    _t: Date.now(),
                    _r: uuidv4(),
                    ...inner,
                };
            }

            const res = await axios.post('/api/auth/login', body, { withCredentials: true });
            const result = await unwrapApiBody(res.data);

            this.applyAuthTokens(result);
        },
        /** Terapkan access token + sesi dari respons login/refresh. */
        applyAuthTokens(result) {
            this.token = result.token;
            this.user = result.user ?? this.user;
            this.session_id = result.session_id || this.session_id || null;

            if (this.token) {
                axios.defaults.headers.common.Authorization = `Bearer ${this.token}`;
            }
            if (this.session_id) {
                axios.defaults.headers.common['X-Session-Id'] = this.session_id;
            }
        },
        /**
         * Pulihkan access token dari refresh cookie/body (A7) — dipanggil sebelum boot bila token kosong.
         */
        async tryRestoreSession() {
            if (this.token) {
                return true;
            }

            try {
                const res = await axios.post(
                    '/api/auth/refresh',
                    {
                        _t: Date.now(),
                        _r: uuidv4(),
                    },
                    { withCredentials: true },
                );
                const result = await unwrapApiBody(res.data);
                this.applyAuthTokens(result);

                return Boolean(this.token);
            } catch {
                return false;
            }
        },
        /**
         * Hapus token & persistensi di klien tanpa memanggil API / reload halaman.
         * Dipakai saat boot gagal (401/403) agar router bisa mengarahkan ke /login.
         */
        clearClientSession() {
            disconnectFwRealtime();
            useFwChatTypingStore().stopListening();

            this.token = null;
            this.user = null;
            this.session_id = null;
            this.modules = [];
            this.permissions = [];
            this.demo = null;
            this.moduleSlugById = {};
            this.config = {};
            this.realtime = { enabled: false, sse: false, ws: false, path: 'rt' };
            this.groups = [];
            this.active_group_id = null;
            this.isLoaded = false;

            delete axios.defaults.headers.common.Authorization;
            delete axios.defaults.headers.common['X-Session-Id'];

            authPersistStorage.removeItem('auth');
            sessionStorage.removeItem(AUTH_PERSIST_MODE_KEY);
            localStorage.removeItem('modules');

            if (import.meta.env.PROD) {
                const cookieName = 'fw_refresh';
                document.cookie = `${cookieName}=;path=/api/auth;expires=Thu, 01 Jan 1970 00:00:00 GMT`;
            }
        },
        async logout() {
            try {
                await axios.post('/api/auth/logout');
            } catch {
                // Abaikan error (token mungkin sudah invalid)
            }

            this.clearClientSession();

            // Hard redirect (full page reload) — membersihkan semua state di memory
            const base = (typeof import.meta.env.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/').replace(/\/$/, '');
            window.location.replace(`${base}/login`);
        },
        async applyBootPayload(body) {
            if (!body || typeof body !== 'object') {
                return;
            }
            this.user = body.user ?? null;
            this.user_context = body.user_context ?? null;
            this.modules = Array.isArray(body.modules) ? body.modules : [];
            this.moduleSlugById = buildModuleSlugById(this.modules);
            this.config = body.config ?? {};
            this.realtime = body.realtime ?? { enabled: false, sse: false, ws: false, path: 'rt' };
            this.groups = Array.isArray(body.groups) ? body.groups : [];
            this.active_group_id =
                body.active_group_id !== undefined && body.active_group_id !== null
                    ? String(body.active_group_id)
                    : null;
            this.session_id = body.session_id ?? this.session_id;

            if (this.session_id) {
                axios.defaults.headers.common['X-Session-Id'] = this.session_id;
            }

            const permissionsEnc = body.permissions;
            this.permissions = Array.isArray(permissionsEnc)
                ? permissionsEnc
                : await decryptPayload(permissionsEnc ?? '');

            this.demo =
                body.demo && typeof body.demo === 'object'
                    ? body.demo
                    : { mode_enabled: false, is_demo_account: false, impersonating: false, personas: [] };
        },
        async boot() {
            const res = await axios.get('/api/fw/boot');
            const body = await unwrapApiBody(res.data);

            await this.applyBootPayload(body);

            this.isLoaded = true;
        },
        /**
         * Ganti grup aktif (sesi). Setelah sukses, muat ulang aplikasi ke `/` seperti pasca-login
         * (boot ulang, tab dikosongkan, modul awal grup dibuka).
         */
        async switchGroup(groupId) {
            const gid = groupId != null ? String(groupId).trim() : '';
            if (!gid) {
                throw new Error('Grup tidak valid');
            }
            await axios.post('/api/auth/switch-group', { group_id: gid });

            /** USE_PUBLIC_PAGE: tanpa flag, reload `/` dialihkan ke portal /front. */
            markAllowRootApp();
            const base = (typeof import.meta.env.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/')
                .replace(/\/$/, '');
            window.location.replace(`${base}/`);
        },
        /**
         * Impersonate persona demo — reload penuh seperti switchGroup.
         * @param {string} userId
         */
        async demoImpersonate(userId) {
            const uid = userId != null ? String(userId).trim() : '';
            if (!uid) {
                throw new Error('Persona tidak valid');
            }
            await axios.post('/api/auth/demo-impersonate', { user_id: uid });

            markAllowRootApp();
            const base = (typeof import.meta.env.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/')
                .replace(/\/$/, '');
            window.location.replace(`${base}/`);
        },
        /** Hentikan impersonasi — kembali ke akun demo tanpa otoritas. */
        async demoStop() {
            await axios.post('/api/auth/demo-stop', {});

            markAllowRootApp();
            const base = (typeof import.meta.env.BASE_URL === 'string' ? import.meta.env.BASE_URL : '/')
                .replace(/\/$/, '');
            window.location.replace(`${base}/`);
        },

        /**
         * Gabungkan `partial` ke satu modul di `modules` (hasil boot: flat atau pohon `children`).
         * Dipakai setelah update dari code-module agar SidebarLeft / useMenuTree reaktif tanpa boot ulang.
         */
        patchModulesEntry(moduleId, partial) {
            const id = moduleId != null ? String(moduleId) : '';
            if (!id || !partial || typeof partial !== 'object') {
                return false;
            }

            const applyToNode = (node) => {
                if (!node || typeof node !== 'object') {
                    return false;
                }
                const mid = node.module_id != null ? String(node.module_id) : '';
                if (mid !== id) {
                    return false;
                }
                Object.assign(node, partial);

                return true;
            };

            const walkTree = (nodes) => {
                if (!Array.isArray(nodes)) {
                    return false;
                }
                for (const node of nodes) {
                    if (applyToNode(node)) {
                        return true;
                    }
                    if (Array.isArray(node.children) && node.children.length > 0 && walkTree(node.children)) {
                        return true;
                    }
                }

                return false;
            };

            const mods = this.modules;
            if (!Array.isArray(mods) || mods.length === 0) {
                return false;
            }

            const first = mods[0];
            if (first && Array.isArray(first.children)) {
                const ok = walkTree(mods);
                if (ok) {
                    this.moduleSlugById = buildModuleSlugById(this.modules);
                }
                return ok;
            }

            const idx = mods.findIndex((m) => m != null && String(m.module_id) === id);
            if (idx === -1) {
                return false;
            }
            this.modules[idx] = { ...this.modules[idx], ...partial };
            this.moduleSlugById = buildModuleSlugById(this.modules);

            return true;
        },
        async savePreference(key, value) {
            // placeholder – akan diisi modul khusus bila diperlukan
        },
        async updateProfile(data) {
            const res = await axios.put('/api/auth/profile', data);
            const result = await unwrapApiBody(res.data);
            if (result?.user) {
                this.user = result.user;
            }
            return result;
        },
        async uploadAvatar(file) {
            const formData = new FormData();
            formData.append('avatar', file);
            const res = await axios.post('/api/auth/profile/avatar', formData, {
                headers: { 'Content-Type': 'multipart/form-data' },
            });
            const result = await unwrapApiBody(res.data);
            if (result?.user) {
                this.user = result.user;
            }
            return result;
        },
    },
    persist: {
        storage: authPersistStorage,
        /**
         * Hanya token + identitas ringan; modules/permissions/config/isLoaded
         * tidak di-persist agar setelah refresh `isLoaded` kembali false dan
         * router memanggil `boot()` — data disegarkan dari server seperti pasca-login.
         */
        pick: AUTH_PERSIST_PICK,
    },
});

