<script setup>
import { computed, onMounted, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useFwChatTypingStore } from '@/stores/fwChatTyping';
import { useModulesStore } from '@/stores/modules';
import { useThemeStore } from '@/stores/theme';
import { useLayoutStore } from '@/stores/layout';
import {
    openModuleFromRouteQuery,
    syncBrowserPathForModule,
} from '@/composables/useFwModuleDeepLink';
import { applyFwAppearanceFromAuthConfig } from '@/composables/useFwAppearance';
import {
    applyDocumentBranding,
    normalizeBranding,
    resolveAppDisplayName,
} from '@/utils/fwBranding';
import AppHeader from '@/components/layout/AppHeader.vue';
import SidebarLeft from '@/components/layout/SidebarLeft.vue';
import SidebarRight from '@/components/layout/SidebarRight.vue';
import AppMenuHorizontal from '@/components/layout/AppMenuHorizontal.vue';
import MainContainer from '@/components/layout/MainContainer.vue';

const auth = useAuthStore();
const chatTypingStore = useFwChatTypingStore();
const modulesStore = useModulesStore();
const theme = useThemeStore();
const layout = useLayoutStore();
const route = useRoute();
const router = useRouter();

/** Buka modul dari path / query setelah boot (sekali per lokasi). */
let lastDeepLinkKey = '';
async function tryOpenModuleDeepLink() {
    if (!auth.isLoaded || !Array.isArray(auth.modules) || auth.modules.length === 0) {
        return;
    }
    const key = JSON.stringify({
        path: route.path,
        moduleId: route.params.moduleId,
        m: route.query.m,
        module: route.query.module,
        route: route.query.route,
        pathQ: route.query.path,
    });
    if (key === lastDeepLinkKey) return;
    lastDeepLinkKey = key;
    const opened = await openModuleFromRouteQuery(
        route.query,
        auth.modules,
        modulesStore,
        route.path,
        route.params,
    );
    if (!opened) {
        lastDeepLinkKey = '';
    }
}

/** Sinkronkan URL browser dengan tab modul aktif; tanpa tab → `/`. */
function syncActiveTabRoute() {
    if (!auth.isLoaded) return;
    if (!modulesStore.activeTab) {
        syncBrowserPathForModule(router, null, auth.modules);
        return;
    }
    const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
    syncBrowserPathForModule(router, tab?.module_id ?? null, auth.modules);
}

const hasSidebarRight = computed(() => !!auth.config?.sidebar_right);

/**
 * Layout menu: preferensi user (meta.menu_layout) menang;
 * jika belum diset, pakai default organisasi dari Konfigurasi Tampilan.
 */
const isMenuHorizontal = computed(() => {
    const userLayout = String(auth.user?.meta?.menu_layout ?? '')
        .trim()
        .toLowerCase();
    if (userLayout === 'horizontal' || userLayout === 'vertical') {
        return userLayout === 'horizontal';
    }
    return String(auth.config?.ui_defaults?.menu_layout ?? 'vertical').trim().toLowerCase() === 'horizontal';
});

/** Nama aplikasi di footer (override tampilan atau APP_NAME). */
const footerAppName = computed(() =>
    resolveAppDisplayName(normalizeBranding(auth.config?.ui_branding), auth.config?.app_name || 'E-Proc KBI'),
);

/** Baris pertama `config.pendataan_rilis_active` dari boot API. */
const activePendataanRilisLabel = computed(() => {
    const rows = auth.config?.pendataan_rilis_active;
    if (!Array.isArray(rows) || rows.length === 0) {
        return '';
    }
    const r = rows[0];
    if (!r || typeof r !== 'object') {
        return '';
    }
    const tahun = r.tahun != null ? String(r.tahun) : '';
    const versi = r.versi != null ? String(r.versi).trim() : '';
    const ket = r.keterangan != null ? String(r.keterangan).trim() : '';
    const parts = [];
    if (tahun) {
        parts.push(`Tahun ${tahun}`);
    }
    if (versi) {
        parts.push(`v${versi.replace(/^v/i, '')}`);
    }
    if (ket) {
        parts.push(ket);
    }
    if (parts.length > 0) {
        return parts.join(' · ');
    }
    if (r.id != null) {
        return `Rilis #${r.id}`;
    }
    return '';
});


onMounted(() => {
    chatTypingStore.ensureListening();
    theme.init(
        auth.config?.theme_mode,
        auth.config?.theme_style,
        auth.config?.ui_defaults?.theme_mode,
    );
    applyFwAppearanceFromAuthConfig(auth);
    applyDocumentBranding(normalizeBranding(auth.config?.ui_branding), auth.config?.app_name);
    void tryOpenModuleDeepLink();
});

watch(
    () => [
        auth.config?.ui_css_vars,
        auth.config?.ui_tw_theme,
        auth.config?.ui_form_style,
        auth.config?.ui_soft,
        auth.config?.ui_accent_catalog,
    ],
    () => {
        applyFwAppearanceFromAuthConfig(auth);
    },
    { deep: true },
);

watch(
    () => [auth.config?.ui_branding, auth.config?.app_name],
    () => {
        applyDocumentBranding(normalizeBranding(auth.config?.ui_branding), auth.config?.app_name);
    },
    { deep: true },
);

watch(
    () => [
        auth.isLoaded,
        route.path,
        route.params.moduleId,
        route.query.m,
        route.query.module,
        route.query.route,
        route.query.path,
    ],
    () => {
        void tryOpenModuleDeepLink();
    },
);

watch(
    () => modulesStore.activeTab,
    () => {
        syncActiveTabRoute();
    },
);
</script>

<template>
    <div
        class="fw-shell"
        :class="{
            'sidebar-right': hasSidebarRight && layout.sidebarRightVisible,
            'sidebar-collapsed': layout.sidebarCollapsed,
            'menu-horizontal': isMenuHorizontal,
        }"
    >
        <AppHeader />
        <AppMenuHorizontal v-if="isMenuHorizontal" />
        <SidebarLeft v-else />
        <MainContainer />
        <SidebarRight v-if="hasSidebarRight && layout.sidebarRightVisible" />
        <footer class="fw-footer">
            <div class="fw-footer-left">
                <span class="fw-footer-copyright">
                    © {{ new Date().getFullYear() }} {{ footerAppName }}. All rights reserved.
                </span>
                <span
                    v-if="activePendataanRilisLabel"
                    class="fw-footer-pendataan-rilis-text"
                    :title="'Rilis pendataan aktif: ' + activePendataanRilisLabel"
                >{{ activePendataanRilisLabel }}</span>

            </div>
            <div class="fw-footer-right">
                <span class="fw-footer-version">v{{ auth.config?.version || '1.0.0' }}</span>
                <span class="fw-footer-sep">•</span>
                <span class="fw-footer-client">{{ auth.config?.kode_client || 'DEFAULT' }}</span>
            </div>
        </footer>
    </div>
</template>

<style scoped>
.fw-shell {
    display: grid;
    grid-template-columns: var(--fw-sidebar-width, 265px) minmax(0, 1fr);
    /* minmax(0,1fr): cegah baris konten memanjang ikut tinggi form (min-height:auto). */
    grid-template-rows: var(--fw-header-height, 56px) minmax(0, 1fr) var(--fw-footer-height, 40px);
    width: 100%;
    min-width: 0;
    height: 100vh;
    max-height: 100vh;
    overflow: hidden;
}

.fw-shell.sidebar-right {
    grid-template-columns: var(--fw-sidebar-width, 265px) minmax(0, 1fr) var(--fw-sidebar-right-width, 280px);
}

.fw-shell.menu-horizontal {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: var(--fw-header-height, 56px) 44px minmax(0, 1fr) var(--fw-footer-height, 40px);
}

.fw-shell.menu-horizontal.sidebar-right {
    grid-template-columns: minmax(0, 1fr) var(--fw-sidebar-right-width, 280px);
    grid-template-rows: var(--fw-header-height, 56px) 44px minmax(0, 1fr) var(--fw-footer-height, 40px);
}

.fw-shell.menu-horizontal.sidebar-collapsed {
    grid-template-columns: minmax(0, 1fr);
}

.fw-shell.menu-horizontal.sidebar-collapsed.sidebar-right {
    grid-template-columns: minmax(0, 1fr) var(--fw-sidebar-right-width, 280px);
}

.fw-shell.sidebar-collapsed {
    grid-template-columns: var(--fw-sidebar-collapsed-width, 75px) minmax(0, 1fr);
}

.fw-shell.sidebar-collapsed.sidebar-right {
    grid-template-columns: var(--fw-sidebar-collapsed-width, 75px) minmax(0, 1fr) var(--fw-sidebar-right-width, 280px);
}

.fw-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 1.5rem;
    background: var(--fw-bg2);
    color: var(--fw-text-muted);
    font-size: var(--fw-font-size-sm);
    font-weight: 500;
    border-top: 1px solid var(--fw-border);
    min-width: 0;
    box-sizing: border-box;
}

.fw-footer-left,
.fw-footer-right {
    display: flex;
    align-items: center;
    gap: 0.5rem;
}

.fw-footer-copyright {
    letter-spacing: 0.01em;
}

.fw-footer-sep {
    opacity: 0.6;
}

.fw-footer-version {
    font-weight: 600;
    color: var(--fw-accent);
}

.fw-footer-pendataan-rilis-text {
    margin-left: 0.5rem;
    font-size: var(--fw-font-size-sm);
    font-weight: 700;
    color: var(--fw-text-primary);
}
</style>

