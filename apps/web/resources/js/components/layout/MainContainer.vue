<script setup>
import { ref, computed, onMounted, nextTick, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import { useSwal } from '@/composables/useSwal';
import { iconSeverityToPrimeflexClass, parseIconField } from '@/utils/iconField';
import { useFwHeaderTabs } from '@/composables/useFwHeaderTabs';
import { useFwModuleTabActions } from '@/composables/useFwModuleTabActions';
import { useFilterPanelStore } from '@/stores/filterPanel';
import AppFilterPanel from '@/components/ui/AppFilterPanel.vue';
import AppWelcomeHero from '@/components/ui/AppWelcomeHero.vue';
import { metaConfirmOnCloseEnabled } from '~modules/code-module/code-module-helpers.js';
import { resolveModuleIdFromLocation } from '@/composables/useFwModuleDeepLink';
import { planStartupModuleOpen, resolveHomeModuleId } from '@/utils/fwStartupModule';

/**
 * Cari entri modul di `auth.modules` (pohon atau flat) sesuai RBAC boot.
 * @param {unknown} nodes
 * @param {string} moduleId
 * @returns {Record<string, unknown>|null}
 */
function findAuthModuleById(nodes, moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id || !Array.isArray(nodes)) {
        return null;
    }
    for (const n of nodes) {
        if (!n || typeof n !== 'object') {
            continue;
        }
        if (String(n.module_id ?? '') === id) {
            return n;
        }
        const children = n.children;
        if (Array.isArray(children) && children.length > 0) {
            const found = findAuthModuleById(children, moduleId);
            if (found) {
                return found;
            }
        }
    }
    return null;
}

const route = useRoute();
const auth = useAuthStore();
const modulesStore = useModulesStore();
const filterPanelStore = useFilterPanelStore();
const { confirm: swalConfirm } = useSwal();
const { tabsVisible, tabsKeepAlive } = useFwHeaderTabs();
const { requestCloseTab, activateTab } = useFwModuleTabActions();

const tabContextMenu = ref(null);
const contextTabId = ref(null);

const activeTab = computed(() =>
    modulesStore.tabs.find((t) => t.id === modulesStore.activeTab) || null,
);

/** Panel filter docked aktif — layout konten modul jadi flex row. */
const dockedFilterVisible = computed(() => {
    const tabId = modulesStore.activeTab;
    if (!tabId) {
        return false;
    }
    const entry = filterPanelStore.byTab[tabId];
    return Boolean(entry?.visible && entry.mode === 'docked' && entry.component);
});

const modalHeader = computed(() => modulesStore.modal?.label || 'Modul');

/** Lebar Dialog shell dari opsi openModule / meta modul (fallback default lama). */
const modalDialogStyle = computed(() => ({
    width: modulesStore.modal?.dialogWidth || 'min(1100px, 92vw)',
}));

/** Maximize pada Dialog shell bila diminta pemanggil / meta. */
const modalMaximizable = computed(() => Boolean(modulesStore.modal?.maximizable));

const menuModules = computed(() =>
    (auth.modules || []).filter((m) => m.active !== 0 && m.onmenu !== 0),
);

/**
 * `public/landingpage.html` — path dari document root web server.
 * Jangan pakai `import.meta.env.BASE_URL`: di build Vite itu prefix folder aset, bukan root dokumen.
 */
const landingPageSrc = '/landingpage.html';

/** Default: minta konfirmasi kecuali `meta.confirmOnClose` eksplisit `0` (lihat `metaConfirmOnCloseEnabled`). */
function tabWantsConfirmOnClose(tab) {
    return metaConfirmOnCloseEnabled(tab?.meta);
}

/** Tutup tab lain, kecuali tab yang dikunci (dashboard / tab-no-close). */
async function requestCloseOthers(keepId) {
    /** Tab yang boleh ditutup — abaikan dashboard yang dikunci. */
    const toClose = modulesStore.tabs.filter((t) => t.id !== keepId && t.closable !== false);
    if (toClose.length === 0) {
        return;
    }
    if (toClose.some(tabWantsConfirmOnClose)) {
        const ok = await swalConfirm(
            'Tutup tab lainnya?',
            'Satu atau lebih tab meminta konfirmasi sebelum ditutup.',
            'Tutup',
            'Batal',
        );
        if (!ok) {
            return;
        }
    }
    modulesStore.closeOthers(keepId);
}

/** Tutup tab di kanan, kecuali tab yang dikunci. */
async function requestCloseToRight(id) {
    const idx = modulesStore.tabs.findIndex((t) => t.id === id);
    if (idx === -1) {
        return;
    }
    /** Tab kanan yang boleh ditutup. */
    const toClose = modulesStore.tabs.slice(idx + 1).filter((t) => t.closable !== false);
    if (toClose.length === 0) {
        return;
    }
    if (toClose.some(tabWantsConfirmOnClose)) {
        const ok = await swalConfirm(
            'Tutup tab di kanan?',
            'Satu atau lebih tab meminta konfirmasi sebelum ditutup.',
            'Tutup',
            'Batal',
        );
        if (!ok) {
            return;
        }
    }
    modulesStore.closeToRight(id);
}

const tabContextItems = computed(() => {
    const id = contextTabId.value;
    if (!id) return [];
    const idx = modulesStore.tabs.findIndex((t) => t.id === id);
    const tab = idx >= 0 ? modulesStore.tabs[idx] : null;
    const hasOthers = modulesStore.tabs.some((t) => t.id !== id && t.closable !== false);
    const hasRight = idx >= 0 && modulesStore.tabs.slice(idx + 1).some((t) => t.closable !== false);
    const closable = tab?.closable !== false;
    const items = [];
    if (closable) {
        items.push({ label: 'Tutup', icon: 'pi pi-times', command: () => void requestCloseTab(id) });
        if (hasOthers) {
            items.push({
                label: 'Tutup lainnya',
                icon: 'pi pi-times-circle',
                command: () => void requestCloseOthers(id),
            });
        }
        if (hasRight) {
            items.push({
                label: 'Tutup tab di kanan',
                icon: 'pi pi-angle-double-right',
                command: () => void requestCloseToRight(id),
            });
        }
    } else {
        items.push({ label: 'Tab ini dikunci', icon: 'pi pi-lock', disabled: true });
    }
    return items;
});

function openModule(mod, payload = null) {
    modulesStore.openModule(mod, false, payload);
}

/** Akses cepat: ikon modul bisa berformat `kelas|#hex`. */
function menuModuleQuickIconAttrs(mod) {
    const { classNames, color, severity } = parseIconField(String(mod?.icon ?? ''));
    const classes = [classNames || 'pi pi-folder', 'fa-fw'];
    if (severity) {
        const sevClass = iconSeverityToPrimeflexClass(severity);
        if (sevClass) {
            classes.push(sevClass);
        }
    }
    return {
        class: classes,
        style: color ? { color } : undefined,
    };
}

function onTabContextMenu(e, tabId) {
    e.preventDefault();
    contextTabId.value = tabId;
    tabContextMenu.value?.show(e);
}

function onTabAuxClick(e, tabId) {
    if (e.button === 1) {
        const tab = modulesStore.tabs.find((t) => t.id === tabId);
        if (tab?.closable === false) {
            return;
        }
        e.preventDefault();
        void requestCloseTab(tabId);
    }
}

/** Buka modul first-load (dashboard) meski URL `/m/{slug}` sudah menunjuk modul lain. */
async function tryOpenStartupModule() {
    if (!auth.isLoaded) {
        return;
    }
    /** module_id first-load grup, atau dashboard. */
    const moduleId = resolveHomeModuleId(auth);
    if (!moduleId) {
        return;
    }
    /** Tab home sudah ada (deep-link ke dashboard, atau startup sebelumnya). */
    const alreadyOpen = modulesStore.tabs.some((t) => t.module_id === moduleId);
    /** Modul dari path `/m/{slug}` / query — jangan jadi tab aktif home. */
    const fromUrl = resolveModuleIdFromLocation(
        route.query,
        route.path,
        auth.modules,
        route.params,
    );
    /** Buka home di latar; aktifkan hanya jika URL tidak menunjuk modul lain. */
    const plan = planStartupModuleOpen({
        startupModuleId: moduleId,
        deepLinkModuleId: fromUrl,
        alreadyOpen,
    });
    if (!plan.open) {
        return;
    }
    const mod = findAuthModuleById(auth.modules, moduleId);
    if (!mod || Number(mod.active ?? 1) === 0) {
        return;
    }
    await modulesStore.openModule(mod, false, null, false, null, {
        activate: plan.activate,
        insertAt: 'start',
    });
}

onMounted(() => {
    void (async () => {
        await nextTick();
        await new Promise((resolve) => {
            requestAnimationFrame(() => requestAnimationFrame(resolve));
        });
        await tryOpenStartupModule();
    })();
});

/** Ulangi first-load jika boot selesai setelah MainContainer terpasang. */
watch(
    () => auth.isLoaded,
    (loaded) => {
        if (loaded) {
            void tryOpenStartupModule();
        }
    },
);
</script>

<template>
    <main class="fw-main fw-main-themed">
        <div
            v-if="modulesStore.tabs.length && tabsVisible"
            class="fw-tabbar fw-tabbar-chrome"
            role="presentation"
        >
            <div class="fw-tabbar-scroll" role="tablist" aria-label="Tab modul terbuka">
                <div v-for="tab in modulesStore.tabs" :key="tab.id" class="fw-tab fw-tab-chrome"
                    :class="{ active: tab.id === modulesStore.activeTab }" role="tab"
                    :aria-selected="tab.id === modulesStore.activeTab"
                    :tabindex="tab.id === modulesStore.activeTab ? 0 : -1"
                    @click="activateTab(tab.id)"
                    @contextmenu="onTabContextMenu($event, tab.id)" @auxclick="onTabAuxClick($event, tab.id)">
                    <i
                        :class="[tab.icon || 'pi pi-folder', tab.iconColorClass].filter(Boolean)"
                        class="fw-tab-icon"
                        :style="tab.iconStyle"
                        aria-hidden="true"
                    />
                    <span class="fw-tab-label">{{ tab.label ?? tab.module_id ?? 'Modul' }}</span>
                    <button v-if="tab.closable !== false" class="fw-tab-close" type="button" aria-label="Tutup tab"
                        @click.stop="void requestCloseTab(tab.id)">
                        <i class="pi pi-times" aria-hidden="true"></i>
                    </button>
                </div>
            </div> 
        </div>
        <ContextMenu ref="tabContextMenu" :model="tabContextItems" />
        <section class="fw-content" :class="{ 'fw-content--filter-docked': dockedFilterVisible }">
            <div class="fw-content-module flex-1 min-w-0 min-h-0 flex flex-column">
                <div
                    v-if="!modulesStore.tabs.length"
                    class="fw-welcome-home flex-1 min-h-0 overflow-auto"
                >
                    <AppWelcomeHero />
                </div>
                <!-- Keep-alive tab: semua tab terbuka tetap mounted; hanya pane aktif yang tampil -->
                <template v-else-if="tabsKeepAlive">
                    <div
                        v-for="tab in modulesStore.tabs"
                        :key="tab.id"
                        class="fw-module-tab-pane"
                        :class="{ 'fw-module-tab-pane--active': tab.id === modulesStore.activeTab }"
                    >
                        <component :is="tab.component" :payload="tab.payload" />
                    </div>
                </template>
                <component
                    v-else-if="activeTab"
                    :is="activeTab.component"
                    :key="activeTab.id"
                    :payload="activeTab.payload"
                />
            </div>
            <AppFilterPanel variant="docked" />
        </section>

        <AppFilterPanel variant="floating" />

        <Dialog
            v-model:visible="modulesStore.modal.visible"
            :header="modalHeader"
            modal
            :style="modalDialogStyle"
            :maximizable="modalMaximizable"
            :breakpoints="{ '1200px': '96vw', '768px': '98vw' }"
            :draggable="false"
            :dismissableMask="true"
            @hide="modulesStore.closeModal()"
        >
            <component
                :is="modulesStore.modal.component"
                v-if="modulesStore.modal.component"
                :key="modulesStore.modal.openKey"
                :payload="modulesStore.modal.payload"
            />
        </Dialog>
    </main>
</template>

<style scoped>
.fw-main {
    min-width: 0;
    min-height: 0;
    height: 100%;
    max-height: 100%;
    display: flex;
    flex-direction: column;
    overflow: hidden;
    background: var(--fw-bg);
}

/* Tab bar — strip di atas konten, tab aktif menyatu dengan area konten */
.fw-tabbar {
    display: flex;
    min-height: 41px;
    align-items: flex-end;
    flex-shrink: 0;
    background: var(--fw-bg2);
    border-bottom: 1px solid var(--fw-border);
    padding-top: 4px;
}

.fw-tabbar-chrome .fw-tabbar-scroll {
    display: flex;
    align-items: flex-end;
    gap: 0;
    padding: 0 10px 0 14px;
    overflow-x: auto;
    overflow-y: hidden;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--fw-text-muted) 35%, transparent) transparent;
    -webkit-overflow-scrolling: touch;
    scroll-snap-type: x proximity;
}

.fw-tabbar-chrome .fw-tabbar-scroll::-webkit-scrollbar {
    height: 5px;
}

.fw-tabbar-chrome .fw-tabbar-scroll::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--fw-text-muted) 40%, transparent);
    border-radius: 99px;
}

.fw-tab-chrome {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 88px;
    max-width: 220px;
    height: 34px;
    padding: 0 10px 0 12px;
    margin-right: 1px;
    border-radius: calc(var(--fw-radius) / 2) calc(var(--fw-radius) / 2) 0 0;
    font-size: var(--fw-font-size-md);
    font-weight: 500;
    color: var(--fw-text-muted);
    cursor: pointer;
    background: transparent;
    border: 1px solid transparent;
    border-bottom: none;
    transition:
        background 0.12s ease,
        color 0.12s ease,
        border-color 0.12s ease,
        box-shadow 0.12s ease;
    flex-shrink: 0;
    scroll-snap-align: start;
    outline: none;
}

.fw-tab-chrome:focus-visible {
    box-shadow: 0 0 0 2px var(--fw-bg2), 0 0 0 4px var(--fw-accent-soft);
    z-index: 3;
}

.fw-tab-chrome .fw-tab-icon {
    font-size: var(--fw-font-size-sm);
    opacity: 0.85;
    flex-shrink: 0;
}

.fw-tab-chrome .fw-tab-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
}

.fw-tab-chrome:not(.active):not(:last-child) {
    border-right-color: color-mix(in srgb, var(--fw-border) 65%, transparent);
}

.fw-tab-chrome:hover:not(.active) {
    background: var(--fw-tab-hover);
    color: var(--fw-text);
}

.fw-tab-chrome.active {
    background: var(--fw-bg);
    color: var(--fw-text);
    font-weight: 600;
    border-color: var(--fw-border);
    border-bottom: 1px solid var(--fw-bg);
    margin-bottom: -1px;
    /* box-shadow: inset 0 2px 0 0 var(--fw-accent); */
    box-shadow: inset 0 2px 0 0 #bccbd7;
    z-index: 2;
}

.fw-tab-chrome.active .fw-tab-icon {
    opacity: 1;
    color: var(--fw-accent);
}

.fw-tab-chrome .fw-tab-close {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    margin-left: 2px;
    margin-right: -4px;
    padding: 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: inherit;
    font-size: var(--fw-font-size-xs);
    line-height: 1;
    cursor: pointer;
    opacity: 0;
    flex-shrink: 0;
    transition: opacity 0.12s ease, background 0.12s ease, color 0.12s ease;
}

@media (pointer: coarse) {
    .fw-tab-chrome .fw-tab-close {
        opacity: 0.55;
    }

    .fw-tab-chrome.active .fw-tab-close {
        opacity: 0.75;
    }
}

.fw-tab-chrome:hover .fw-tab-close,
.fw-tab-chrome.active .fw-tab-close,
.fw-tab-chrome:focus-within .fw-tab-close {
    opacity: 0.75;
}

.fw-tab-chrome .fw-tab-close:hover {
    opacity: 1;
    background: var(--fw-tab-hover);
    color: var(--fw-text);
}

.fw-tab-chrome .fw-tab-close:focus-visible {
    opacity: 1;
    outline: none;
    box-shadow: 0 0 0 2px var(--fw-accent-soft);
}

.fw-content {
    flex: 1 1 0%;
    padding: var(--fw-content-padding, 1rem);
    /* Scroll di dalam modul (.re-body / .pl-page), bukan di sini — form panjang tidak geser header+footer form. */
    overflow: hidden;
    font-size: var(--fw-font-size-md);
    box-sizing: border-box;
    max-width: 100%;
    min-height: 0;
    display: flex;
    flex-direction: column;
}

.fw-content--filter-docked {
    display: flex;
    flex-direction: row;
    overflow: hidden;
    padding-right: 0;
}

.fw-content-module {
    flex: 1 1 0%;
    overflow: hidden;
    min-height: 0;
    width: 100%;
    align-self: stretch;
    display: flex;
    flex-direction: column;
    position: relative;
}

/** Pane modul keep-alive — jangan pakai class PrimeFlex `flex` (display:!important mengalahkan v-show). */
.fw-module-tab-pane {
    display: none !important;
    width: 100%;
    min-width: 0;
    min-height: 0;
    align-self: stretch;
}

.fw-module-tab-pane--active {
    display: flex !important;
    /* flex-basis 0% (bukan auto): tinggi dari sisa viewport, bukan tinggi konten form. */
    flex: 1 1 0% !important;
    flex-direction: column;
    overflow: hidden;
    min-height: 0;
    position: relative;
}

.fw-module-tab-pane--active > :deep(*) {
    flex: 1 1 0%;
    min-height: 0;
    min-width: 0;
    align-self: stretch;
}

/* Non keep-alive: root modul langsung di bawah content-module */
.fw-content-module > :deep(*:not(.fw-module-tab-pane):not(.fw-welcome-home)) {
    flex: 1 1 0%;
    min-height: 0;
    min-width: 0;
    align-self: stretch;
}

/* Saat menu horizontal, konten modul mengikuti lebar container shell */
:deep(.fw-shell.menu-horizontal) .fw-content {
    width: 100%;
    max-width: min(1400px, 100%);
    margin: 0 auto;
}

.fw-welcome-home {
    width: 100%;
    min-height: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    justify-content: center;
    overflow: auto;
}

.fw-dashboard {
    max-width: 1400px;
    margin: 0 auto;
    align-items: center;
    justify-content: center;
    height: 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    font-size: var(--fw-font-size-lg);
    padding: 2rem;
    border-radius: var(--fw-radius);
    background: var(--fw-bg2);
    border: 1px solid var(--fw-border);
}

.fw-dashboard--embed {
    display: none;
}

.fw-dashboard-iframe {
    flex: 1;
    width: 100%;
    min-height: min(85vh, 56rem);
    border: 0;
    border-radius: var(--fw-radius);
    background: var(--fw-bg);
}

.fw-dashboard-header {
    margin-bottom: 1.5rem;
}

.fw-dashboard-title {
    font-size: var(--fw-font-size-lg);
    font-weight: 600;
    margin: 0 0 0.25rem 0;
    color: var(--fw-text);
}

.fw-dashboard-subtitle {
    font-size: var(--fw-font-size-md);
    color: var(--fw-text-muted);
    margin: 0;
}

.fw-stat-grid {
    margin-bottom: 1.5rem;
}

.fw-dashboard-grid {
    margin-bottom: 1rem;
}

.fw-dashboard-card :deep(.p-card-title) {
    font-size: var(--fw-font-size-md);
    font-weight: 600;
    color: var(--fw-text);
}

.fw-dashboard-card :deep(.p-card-content) {
    padding: 1.25rem;
}

.fw-stat-card-sakai :deep(.p-card-content) {
    padding: 1.25rem 1.5rem;
}

.fw-stat-card-sakai :deep(.text-color-secondary) {
    color: var(--fw-text-muted);
    font-size: var(--fw-font-size-md);
}

.fw-empty-modules {
    color: var(--fw-text-muted);
    font-size: var(--fw-font-size-md);
}

.fw-stat-value {
    font-size: var(--fw-font-size-lg);
    font-weight: 700;
    color: var(--fw-text);
}

.fw-stat-icon {
    width: 48px;
    height: 48px;
    border-radius: 12px;
    font-size: 1.25rem;
}

.fw-stat-icon-primary {
    background: var(--fw-accent-soft);
    color: var(--fw-accent);
}

.fw-stat-icon-success {
    background: var(--fw-success-soft);
    color: var(--fw-success);
}

.fw-stat-icon-info {
    background: var(--fw-info-soft);
    color: var(--fw-info);
}

.fw-sdmk-section {
    margin-bottom: 1.5rem;
}

.fw-sdmk-section-title {
    font-size: var(--fw-font-size-lg);
    font-weight: 600;
    margin: 0 0 0.75rem 0;
    color: var(--fw-text);
}

.fw-module-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 12px;
}

.fw-module-card {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 16px 12px;
    border-radius: var(--fw-radius);
    cursor: pointer;
    transition: background 0.2s, transform 0.2s;
    border: 1px solid var(--fw-border);
    background: var(--fw-bg2);
}

.fw-module-card:hover {
    background: var(--fw-accent-soft);
    transform: translateY(-2px);
}

.fw-module-icon {
    width: 40px;
    height: 40px;
    border-radius: var(--fw-radius);
    background: var(--fw-accent-soft);
    color: var(--fw-accent);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 1.125rem;
}

.fw-module-name {
    text-align: center;
    line-height: 1.3;
    font-size: var(--fw-font-size-md);
    color: var(--fw-text);
}
</style>
