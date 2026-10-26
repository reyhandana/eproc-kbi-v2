<script setup>
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue';
import TieredMenu from 'primevue/tieredmenu';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import { useLayoutStore } from '@/stores/layout';
import { fwModuleMatchesMenuPreviewKeyword, useMenuTree } from '@/composables/useMenuTree';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import AppBrandLogo from '@/components/ui/AppBrandLogo.vue';
import { brandShowsText, normalizeBranding, resolveAppDisplayName } from '@/utils/fwBranding';

const auth = useAuthStore();
const modulesStore = useModulesStore();
const layout = useLayoutStore();

/** Konfigurasi logo branding dari boot. */
const uiBranding = computed(() => normalizeBranding(auth.config?.ui_branding));

/** Nama aplikasi di brand sidebar (selaras AppHeader). */
const brandAppName = computed(() =>
    resolveAppDisplayName(uiBranding.value, auth.config?.app_name || 'Integra'),
);

const brandSubAppName = computed(() => {
    const n = auth.config?.app_sub_name;
    if (typeof n === 'string' && n.trim()) {
        return n.trim();
    }
    return 'Platform Terintegrasi';
});

/** Tampilkan teks brand di samping logo aplikasi. */
const showAppBrandText = computed(() => brandShowsText(uiBranding.value.logo_app_display));

/** Path + ukuran logo saat sidebar collapsed (logo pendek bila ada). */
const collapsedBrandLogo = computed(() => {
    const shortPath = String(uiBranding.value.logo_app_short ?? '').trim();
    if (shortPath) {
        return {
            variant: 'app-short',
            path: shortPath,
            width: uiBranding.value.logo_app_short_width,
            height: uiBranding.value.logo_app_short_height,
        };
    }
    return {
        variant: 'app',
        path: uiBranding.value.logo_app,
        width: uiBranding.value.logo_app_width,
        height: uiBranding.value.logo_app_height,
    };
});

const activeModuleId = computed(() => {
    if (!modulesStore.activeTab) return null;
    const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
    return tab?.module_id ?? null;
});

const { menuSections: rawMenuSections } = useMenuTree(
    (mod, asModal) => modulesStore.openModule(mod, asModal),
    activeModuleId,
);

const expandedKeys = ref({});
/** Per grup menu (header section): default expanded; `false` = user menutup */
const sectionExpandedState = ref({});
const searchKeyword = ref('');
/** Ada teks di kolom cari menu — tombol hapus hanya tampil bila terisi. */
const hasMenuSearch = computed(() => searchKeyword.value.trim() !== '');

/** Scroll container sidebar — root observer sticky section. */
const sidebarNavRef = ref(null);
/** Section brand sedang menempel di atas (tampilkan background). */
const sectionStuckMap = ref({});
/** @type {IntersectionObserver|null} */
let sectionStickyObserver = null;

/** Kosongkan kata kunci cari menu. */
function clearMenuSearch() {
    searchKeyword.value = '';
}

function getSectionKey(section, idx) {
    return `s-${idx}-${section.header ?? 'menu'}`;
}

function isSectionExpanded(section, idx) {
    const k = getSectionKey(section, idx);
    return sectionExpandedState.value[k] !== false;
}

function toggleSectionExpanded(section, idx) {
    const k = getSectionKey(section, idx);
    const open = !isSectionExpanded(section, idx);
    sectionExpandedState.value = { ...sectionExpandedState.value, [k]: open };
}

/** True bila label section menempel di atas area scroll (untuk background). */
function isSectionStuck(section, idx) {
    return !!sectionStuckMap.value[getSectionKey(section, idx)];
}

/** Pantau sentinel per section: background hanya saat sticky di top. */
function setupSectionStickyObservers() {
    sectionStickyObserver?.disconnect();
    sectionStuckMap.value = {};
    const root = sidebarNavRef.value;
    if (!root || layout.sidebarCollapsed) {
        return;
    }

    const sentinels = root.querySelectorAll('.fw-sidebar-section-sticky-sentinel');
    if (sentinels.length === 0) {
        return;
    }

    sectionStickyObserver = new IntersectionObserver(
        (entries) => {
            const next = { ...sectionStuckMap.value };
            for (const entry of entries) {
                const key = entry.target.getAttribute('data-section-key');
                if (!key) {
                    continue;
                }
                next[key] = entry.intersectionRatio === 0;
            }
            sectionStuckMap.value = next;
        },
        { root, threshold: 0 },
    );

    for (const el of sentinels) {
        sectionStickyObserver.observe(el);
    }
}

/** Kumpulkan semua key item yang punya children (expandable) */
function collectExpandableKeys(items) {
    const keys = {};
    if (!Array.isArray(items)) return keys;
    for (const item of items) {
        if (item?.items?.length) {
            keys[item.key] = true;
            Object.assign(keys, collectExpandableKeys(item.items));
        }
    }
    return keys;
}

/**
 * Header / submenu / daun: cocokkan kata kunci dengan konteks path label (brand → folder → …).
 * Daun dengan `module` memakai path menu utuh + field modul (sama pratinjau code-module).
 */
function menuItemMatchesSidebarKeyword(item, keyword, pathStackIncludingSelf) {
    if (!keyword?.trim()) {
        return true;
    }
    if (item?.module && (item.module_id ?? item.module?.module_id)) {
        return fwModuleMatchesMenuPreviewKeyword(item.module, keyword);
    }
    const label = String(item.label ?? '').toLowerCase();
    const stacks = pathStackIncludingSelf.map((p) => String(p).toLowerCase()).filter(Boolean);
    const pathStr = stacks.join(' / ');
    const haystacks = [label, pathStr, ...stacks];
    const k = keyword.trim().toLowerCase();
    const tokens = k.split(/\s+/).filter(Boolean);

    return tokens.every((t) => haystacks.some((h) => h.includes(t)));
}

function filterMenuItems(items, keyword, parentPathStack = []) {
    if (!keyword || !keyword.trim()) {
        return items;
    }
    return items
        .map((item) => {
            const label = String(item.label ?? '').trim();
            const pathHere = [...parentPathStack, label];

            if (item.items) {
                const filtered = filterMenuItems(item.items, keyword, pathHere);
                if (filtered.length > 0) {
                    return { ...item, items: filtered };
                }
                if (menuItemMatchesSidebarKeyword(item, keyword, pathHere)) {
                    return { ...item, items: item.items };
                }

                return null;
            }

            return menuItemMatchesSidebarKeyword(item, keyword, pathHere) ? item : null;
        })
        .filter(Boolean);
}

function filterMenuSections(sections, keyword) {
    if (!keyword || !keyword.trim()) {
        return sections;
    }
    const q = keyword.trim();

    return sections
        .map((sec) => {
            const sectionPath = [String(sec.header ?? '').trim()].filter(Boolean);
            const filtered = filterMenuItems(sec.items, q, sectionPath);
            if (filtered.length > 0) {
                return { header: sec.header, items: filtered };
            }

            return menuItemMatchesSidebarKeyword({ label: sec.header }, q, []) ? sec : null;
        })
        .filter(Boolean);
}

const menuSections = computed(() => filterMenuSections(rawMenuSections.value, searchKeyword.value));

/** Toggle expand/collapse all relevan jika ada minimal satu grup (brand) menu */
const hasMenuSidebarToggle = computed(() => {
    const sections = menuSections.value;
    return Array.isArray(sections) && sections.length > 0;
});

function allExpandableKeysFromSections(sections) {
    const keys = {};
    if (!Array.isArray(sections)) {
        return keys;
    }
    for (const sec of sections) {
        Object.assign(keys, collectExpandableKeys(sec.items));
    }
    return keys;
}

/** Buka semua node PanelMenu + buka semua grup section (brand) */
function expandAllTreeMenu() {
    const sections = menuSections.value;
    expandedKeys.value = { ...allExpandableKeysFromSections(sections) };
    const secOpen = { ...sectionExpandedState.value };
    sections.forEach((sec, idx) => {
        secOpen[getSectionKey(sec, idx)] = true;
    });
    sectionExpandedState.value = secOpen;
}

function collapseAllTreeMenu() {
    expandedKeys.value = {};
    const sections = menuSections.value;
    if (!Array.isArray(sections) || sections.length === 0) {
        return;
    }
    const next = { ...sectionExpandedState.value };
    sections.forEach((sec, idx) => {
        next[getSectionKey(sec, idx)] = false;
    });
    sectionExpandedState.value = next;
}

/** Semua grup brand terbuka + semua node submenu PanelMenu terbuka */
const isMenuFullyExpanded = computed(() => {
    const sections = menuSections.value;
    if (!Array.isArray(sections) || sections.length === 0) {
        return false;
    }
    const allBrandsOpen = sections.every((sec, idx) => isSectionExpanded(sec, idx));
    if (!allBrandsOpen) {
        return false;
    }
    const all = allExpandableKeysFromSections(sections);
    const keys = Object.keys(all);
    if (keys.length === 0) {
        return true;
    }
    const exp = expandedKeys.value;
    return keys.every((k) => Boolean(exp[k]));
});

function toggleExpandAllTreeMenu() {
    if (isMenuFullyExpanded.value) {
        collapseAllTreeMenu();
    } else {
        expandAllTreeMenu();
    }
}

/**
 * Hanya saat mode pencarian aktif: expand semua node + buka semua grup section.
 * Jangan kosongkan expandedKeys tiap kali menuSections berubah (mis. ganti tab /
 * activeModuleId) — itu membuat expand/collapse all dan buka manual ikut reset.
 */
watch(
    [searchKeyword, menuSections],
    ([keyword, sections], [prevKeyword]) => {
        if (keyword?.trim() && Array.isArray(sections) && sections.length > 0) {
            const allKeys = {};
            for (const sec of sections) {
                Object.assign(allKeys, collectExpandableKeys(sec.items));
            }
            expandedKeys.value = allKeys;
            const secOpen = { ...sectionExpandedState.value };
            sections.forEach((sec, idx) => {
                secOpen[getSectionKey(sec, idx)] = true;
            });
            sectionExpandedState.value = secOpen;
        } else if (!keyword?.trim() && prevKeyword !== undefined && String(prevKeyword).trim()) {
            expandedKeys.value = {};
        }
    },
);

/** ── Sidebar collapsed: ikon + TieredMenu flyout (megamenu-style) ── */
const sidebarAsideRef = ref(null);
const collapsedTieredRef = ref(null);
const collapsedFlyoutModel = ref([]);
let collapsedFlyoutHideTimer = null;
const collapsedFlyoutOpenKey = ref(null);

/** Jarak flyout dari tepi kanan sidebar (px) — caret mengisi area ini */
const FLYOUT_SIDEBAR_GAP_PX = 8;
let flyoutResizeListener = null;

/**
 * Posisikan popup di kanan border SidebarLeft + set --fw-flyout-caret-top untuk caret.
 * @param {{ reveal?: boolean }} [opts] — `reveal: false` = hitung posisi tanpa menampilkan (anti-flash).
 */
function positionCollapsedFlyout(opts = {}) {
    const reveal = opts.reveal !== false;
    const m = collapsedTieredRef.value;
    if (!m?.target || !sidebarAsideRef.value) {
        return;
    }
    const el =
        m.container ??
        document.querySelector('.fw-sidebar-tiered-flyout-root.p-tieredmenu.p-tieredmenu-overlay');
    if (!el) {
        return;
    }
    const trigger = m.target;
    const sr = sidebarAsideRef.value.getBoundingClientRect();
    const tr = trigger.getBoundingClientRect();
    const margin = 8;
    const left = sr.right + FLYOUT_SIDEBAR_GAP_PX;

    el.style.position = 'fixed';
    el.style.left = `${left}px`;
    el.style.margin = '0';
    el.style.transform = 'none';
    el.style.minWidth = '';
    el.style.maxWidth = `min(28rem, calc(100vw - ${left + margin}px))`;

    const h = el.getBoundingClientRect().height || el.offsetHeight || 0;
    let top = tr.top + tr.height / 2 - h / 2;
    top = Math.max(margin, Math.min(top, window.innerHeight - Math.max(h, 48) - margin));
    el.style.top = `${top}px`;

    const popupTop = el.getBoundingClientRect().top;
    const caretY = tr.top + tr.height / 2 - popupTop;
    el.style.setProperty('--fw-flyout-caret-top', `${caretY}px`);

    if (reveal) {
        el.classList.add('fw-sidebar-flyout-position-ready');
    }
}

/**
 * Hitung posisi beberapa frame (tinggi/layout), baru tampilkan — hindari flash posisi default PrimeVue.
 */
function schedulePositionCollapsedFlyout() {
    requestAnimationFrame(() => {
        positionCollapsedFlyout({ reveal: false });
        requestAnimationFrame(() => {
            positionCollapsedFlyout({ reveal: false });
            requestAnimationFrame(() => {
                positionCollapsedFlyout({ reveal: true });
            });
        });
    });
}

function clearCollapsedFlyoutHideTimer() {
    if (collapsedFlyoutHideTimer != null) {
        clearTimeout(collapsedFlyoutHideTimer);
        collapsedFlyoutHideTimer = null;
    }
}

function scheduleCollapsedFlyoutHide() {
    clearCollapsedFlyoutHideTimer();
    collapsedFlyoutHideTimer = setTimeout(() => {
        collapsedTieredRef.value?.hide();
        collapsedFlyoutOpenKey.value = null;
        collapsedFlyoutHideTimer = null;
    }, 220);
}

function isItemOrDescendantActive(item) {
    if (!item) return false;
    if (item.module_id && activeModuleId.value === item.module_id) {
        return true;
    }
    if (Array.isArray(item.items)) {
        return item.items.some((ch) => isItemOrDescendantActive(ch));
    }
    return false;
}

function runMenuItemCommand(item, originalEvent) {
    if (typeof item?.command === 'function') {
        item.command({ originalEvent, item });
    }
}

/** Folder / header menu (punya submenu) — ikon di sidebar collapsed dibuat tebal */
function isCollapsedFolderItem(item) {
    if (!item) return false;
    if (Array.isArray(item.items) && item.items.length > 0) {
        return true;
    }
    const c = item.class;
    return typeof c === 'string' && c.includes('fw-menuitem-header');
}

async function openCollapsedFlyout(event, item) {
    clearCollapsedFlyoutHideTimer();
    if (!item?.items?.length) {
        collapsedTieredRef.value?.hide();
        collapsedFlyoutOpenKey.value = null;
        return;
    }
    collapsedFlyoutModel.value = item.items;
    collapsedFlyoutOpenKey.value = item.key ?? null;
    await nextTick();
    const m = collapsedTieredRef.value;
    if (!m) {
        return;
    }
    if (m.visible) {
        m.hide();
        await nextTick();
    }
    m.target = null;
    m.show(event);
}

function onCollapsedTriggerEnter(event, item) {
    if (!item?.items?.length) {
        collapsedTieredRef.value?.hide();
        collapsedFlyoutOpenKey.value = null;
        return;
    }
    openCollapsedFlyout(event, item);
}

function onCollapsedTriggerLeave() {
    scheduleCollapsedFlyoutHide();
}

function onCollapsedTriggerClick(event, item) {
    if (!item?.items?.length) {
        runMenuItemCommand(item, event);
        return;
    }
    event.preventDefault();
    if (collapsedFlyoutOpenKey.value === item.key && collapsedTieredRef.value?.visible) {
        collapsedTieredRef.value.hide();
        collapsedFlyoutOpenKey.value = null;
        return;
    }
    openCollapsedFlyout(event, item);
}

function onCollapsedTieredShow() {
    clearCollapsedFlyoutHideTimer();
    schedulePositionCollapsedFlyout();
    /* Cadangan: jika container / tinggi terlambat, jangan biarkan tetap opacity 0 */
    setTimeout(() => {
        const el =
            collapsedTieredRef.value?.container ??
            document.querySelector('.fw-sidebar-tiered-flyout-root.p-tieredmenu.p-tieredmenu-overlay');
        if (el && !el.classList.contains('fw-sidebar-flyout-position-ready')) {
            positionCollapsedFlyout({ reveal: true });
        }
    }, 120);
    if (!flyoutResizeListener) {
        flyoutResizeListener = () => {
            if (collapsedTieredRef.value?.container) {
                positionCollapsedFlyout();
            }
        };
        window.addEventListener('resize', flyoutResizeListener);
    }
}

function onCollapsedTieredHide() {
    collapsedFlyoutOpenKey.value = null;
    if (flyoutResizeListener) {
        window.removeEventListener('resize', flyoutResizeListener);
        flyoutResizeListener = null;
    }
}

watch(
    () => layout.sidebarCollapsed,
    (collapsed) => {
        if (!collapsed) {
            clearCollapsedFlyoutHideTimer();
            collapsedTieredRef.value?.hide();
            collapsedFlyoutOpenKey.value = null;
            nextTick(() => setupSectionStickyObservers());
        } else {
            sectionStickyObserver?.disconnect();
            sectionStuckMap.value = {};
        }
    },
);

watch(menuSections, () => {
    nextTick(() => setupSectionStickyObservers());
});

/** Flag: expandedKeys awal sudah diisi dari pohon menu boot. */
const didInitMenuExpandedKeys = ref(false);
watch(
    menuSections,
    (sections) => {
        if (didInitMenuExpandedKeys.value || !Array.isArray(sections) || sections.length === 0) {
            return;
        }
        const keys = allExpandableKeysFromSections(sections);
        if (Object.keys(keys).length > 0) {
            expandedKeys.value = { ...keys };
        }
        const secOpen = { ...sectionExpandedState.value };
        sections.forEach((sec, idx) => {
            secOpen[getSectionKey(sec, idx)] = true;
        });
        sectionExpandedState.value = secOpen;
        didInitMenuExpandedKeys.value = true;
    },
    { immediate: true },
);

onMounted(() => {
    nextTick(() => setupSectionStickyObservers());
});

onBeforeUnmount(() => {
    sectionStickyObserver?.disconnect();
    sectionStickyObserver = null;
    clearCollapsedFlyoutHideTimer();
    if (flyoutResizeListener) {
        window.removeEventListener('resize', flyoutResizeListener);
        flyoutResizeListener = null;
    }
    collapsedTieredRef.value?.hide();
});
</script>

<template>
    <aside
        ref="sidebarAsideRef"
        class="fw-sidebar layout-sidebar"
        :class="{ 'fw-sidebar-collapsed': layout.sidebarCollapsed }"
    >
        <div class="fw-sidebar-brand">
            <div
                v-if="!layout.sidebarCollapsed"
                class="fw-sidebar-brand-inner"
                :class="{ 'fw-sidebar-brand-inner--logo-only': !showAppBrandText }"
            >
                <AppBrandLogo
                    variant="app"
                    :logo-path="uiBranding.logo_app"
                    :width="uiBranding.logo_app_width"
                    :height="uiBranding.logo_app_height"
                >
                    <template #fallback>
                        <div class="fw-logo" aria-hidden="true">
                            <span>FW</span>
                        </div>
                    </template>
                </AppBrandLogo>
                <div v-if="showAppBrandText" class="fw-brand">
                    <span class="fw-app-name">{{ brandAppName }}</span>
                    <span class="fw-app-sub">{{ brandSubAppName }}</span>
                </div>
            </div>
            <div v-else class="fw-sidebar-brand-collapsed">
                <AppBrandLogo
                    :variant="collapsedBrandLogo.variant"
                    :logo-path="collapsedBrandLogo.path"
                    :width="collapsedBrandLogo.width"
                    :height="collapsedBrandLogo.height"
                >
                    <template #fallback>
                        <div class="fw-logo fw-logo--compact" aria-hidden="true">
                            <span>FW</span>
                        </div>
                    </template>
                </AppBrandLogo>
            </div>
            <button
                type="button"
                class="fw-sidebar-collapse-toggle"
                :aria-label="layout.sidebarCollapsed ? 'Buka sidebar' : 'Tutup sidebar'"
                :title="layout.sidebarCollapsed ? 'Buka sidebar' : 'Tutup sidebar'"
                @click="layout.toggleSidebar()"
            >
                <span class="fw-sidebar-collapse-toggle__icon" aria-hidden="true">
                    <span v-if="!layout.sidebarCollapsed" class="fw-sidebar-collapse-toggle__bar" />
                    <i
                        class="pi"
                        :class="layout.sidebarCollapsed ? 'pi-chevron-right' : 'pi-chevron-left'"
                    />
                </span>
            </button>
        </div>
        <div class="fw-sidebar-header">
            <InputGroup v-if="!layout.sidebarCollapsed" class="fw-sidebar-header-search flex-1">
                <InputText
                    v-model="searchKeyword"
                    placeholder="Cari menu..."
                    size="small"
                    class="w-full"
                    @keydown.escape="searchKeyword = ''"
                />
                <InputGroupAddon class="fw-sidebar-header-tree-actions-addon">
                    <Button
                        v-if="hasMenuSearch"
                        icon="pi pi-times"
                        text
                        rounded
                        size="small"
                        severity="secondary"
                        aria-label="Hapus kata kunci"
                        title="Hapus kata kunci"
                        @click="clearMenuSearch"
                    />
                    <Button
                        :icon="isMenuFullyExpanded ? 'pi pi-angle-double-up' : 'pi pi-angle-double-down'"
                        text
                        rounded
                        size="small"
                        severity="secondary"
                        :disabled="!hasMenuSidebarToggle"
                        :aria-label="isMenuFullyExpanded ? 'Tutup semua grup dan submenu' : 'Buka semua grup dan submenu'"
                        :title="isMenuFullyExpanded ? 'Tutup semua grup dan submenu' : 'Buka semua grup dan submenu'"
                        @click="toggleExpandAllTreeMenu"
                    />
                </InputGroupAddon>
            </InputGroup>
        </div>

        <nav
            v-if="!layout.sidebarCollapsed"
            ref="sidebarNavRef"
            class="fw-sidebar-nav layout-menu"
        >
            <div
                v-for="(section, idx) in menuSections"
                :key="getSectionKey(section, idx)"
                class="fw-sidebar-section"
            >
                <div
                    class="fw-sidebar-section-sticky-sentinel"
                    :data-section-key="getSectionKey(section, idx)"
                    aria-hidden="true"
                />
                <button
                    type="button"
                    class="fw-sidebar-section-brand"
                    :class="{
                        'fw-sidebar-section-brand--open': isSectionExpanded(section, idx),
                        'fw-sidebar-section-brand--stuck': isSectionStuck(section, idx),
                    }"
                    :aria-expanded="isSectionExpanded(section, idx)"
                    :aria-controls="`fw-sidebar-section-panel-${idx}`"
                    :id="`fw-sidebar-section-brand-${idx}`"
                    @click="toggleSectionExpanded(section, idx)"
                >
                    <span class="fw-sidebar-section-brand-label">{{ section.header }}</span>
                </button>
                <div
                    :id="`fw-sidebar-section-panel-${idx}`"
                    class="fw-sidebar-section-body"
                    :class="{ 'fw-sidebar-section-body--collapsed': !isSectionExpanded(section, idx) }"
                    role="region"
                    :aria-labelledby="`fw-sidebar-section-brand-${idx}`"
                >
                    <div class="fw-sidebar-section-body-inner">
                        <PanelMenu
                            :model="section.items"
                            v-model:expandedKeys="expandedKeys"
                            :multiple="true"
                            class="fw-panelmenu layout-menu-container"
                        >
                            <template #headericon="{ item, class: headerIconClass }">
                                <AppMenuIcon
                                    :icon="item.icon"
                                    :glyph-class="headerIconClass"
                                    :icon-style="item.iconStyle"
                                    :icon-color-class="item.iconColorClass"
                                    :shape="item.iconShape"
                                />
                            </template>
                            <template #itemicon="{ item, class: itemIconSlotClass }">
                                <AppMenuIcon
                                    :icon="item.icon"
                                    :glyph-class="itemIconSlotClass"
                                    :icon-style="item.iconStyle"
                                    :icon-color-class="item.iconColorClass"
                                    :shape="item.iconShape"
                                />
                            </template>
                            <template #submenuicon="{ active }">
                                <i
                                    :class="active ? 'pi pi-chevron-down' : 'pi pi-chevron-right'"
                                    class="fw-submenu-icon"
                                    aria-hidden="true"
                                />
                            </template>
                        </PanelMenu>
                    </div>
                </div>
            </div>
        </nav>

        <nav v-else class="fw-sidebar-nav fw-sidebar-nav-collapsed layout-menu" aria-label="Menu ringkas">
            <TieredMenu
                ref="collapsedTieredRef"
                :model="collapsedFlyoutModel"
                popup
                append-to="body"
                class="fw-sidebar-tiered-flyout"
                aria-label="Submenu"
                :pt="{
                    root: {
                        class: 'fw-sidebar-tiered-flyout-root',
                        onMouseenter: clearCollapsedFlyoutHideTimer,
                        onMouseleave: scheduleCollapsedFlyoutHide,
                    },
                }"
                @show="onCollapsedTieredShow"
                @hide="onCollapsedTieredHide"
            >
                <template #itemicon="{ item, class: itemIconSlotClass }">
                    <AppMenuIcon
                        :icon="item.icon"
                        :glyph-class="itemIconSlotClass"
                        :icon-style="item.iconStyle"
                        :icon-color-class="item.iconColorClass"
                        :shape="item.iconShape"
                    />
                </template>
            </TieredMenu>
            <div
                v-for="(section, sidx) in menuSections"
                :key="`col-${section.header}-${sidx}`"
                class="fw-sidebar-collapsed-section"
            >
                <div
                    v-for="item in section.items"
                    :key="item.key"
                    class="fw-sidebar-collapsed-item"
                >
                    <Button
                        text
                        rounded
                        size="small"
                        :class="[
                            'fw-sidebar-collapsed-trigger',
                            {
                                'fw-sidebar-collapsed-btn-active': isItemOrDescendantActive(item),
                                'fw-sidebar-collapsed-btn-folder': isCollapsedFolderItem(item),
                            },
                        ]"
                        :aria-label="item.label"
                        :aria-expanded="item.items?.length ? collapsedFlyoutOpenKey === item.key : undefined"
                        :aria-haspopup="item.items?.length ? 'menu' : undefined"
                        :title="item.label"
                        @mouseenter="(e) => onCollapsedTriggerEnter(e, item)"
                        @mouseleave="onCollapsedTriggerLeave"
                        @click="(e) => onCollapsedTriggerClick(e, item)"
                    >
                        <template #icon="{ class: btnIconClass }">
                            <AppMenuIcon
                                :icon="item.icon"
                                :glyph-class="btnIconClass"
                                :icon-style="item.iconStyle"
                                :icon-color-class="item.iconColorClass"
                                :shape="item.iconShape"
                            />
                        </template>
                    </Button>
                </div>
            </div>
        </nav>
    </aside>
</template>

<style scoped>
.fw-sidebar {
    min-height: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
    border-right: 1px solid var(--fw-sidebar-border, var(--fw-border));
    box-shadow: var(--fw-sidebar-shadow, none);
    overflow: visible;
    transition: width 0.2s ease;
    font-size: var(--fw-sidebar-font-size, var(--fw-font-size-md));
    width: 100%;
    max-width: var(--fw-sidebar-width);
    position: relative;
}

/* Ikon menu — PrimeIcons / Tabler; lewati warna khusus (hex / severity) */
.fw-sidebar :deep(.p-panelmenu .p-panelmenu-item-icon:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.p-panelmenu .p-menuitem-icon:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.p-panelmenu .p-panelmenu-header-icon:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.p-panelmenu .p-panelmenu-header-link > .pi:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.p-panelmenu .p-panelmenu-header-link > .ti:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.p-panelmenu .p-panelmenu-item-link > .pi:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.p-panelmenu .p-panelmenu-item-link > .ti:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
.fw-sidebar-nav-collapsed :deep(.fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-icon);
    font-size: var(--fw-sidebar-icon-size, 1.125rem);
    line-height: 1;
    -webkit-font-smoothing: antialiased;
}

/* Container ikon: polos | lingkaran | kotak lembut */
.fw-sidebar :deep(.fw-menu-icon) {
    flex-shrink: 0;
    box-sizing: border-box;
}

.fw-sidebar :deep(.fw-menu-icon--plain) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
}

.fw-sidebar :deep(.fw-menu-icon--circle),
.fw-sidebar :deep(.fw-menu-icon--rounded) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: calc(var(--fw-sidebar-icon-size, 1.125rem) * 1.556);
    height: calc(var(--fw-sidebar-icon-size, 1.125rem) * 1.556);
    border: 1px solid var(--fw-sidebar-border, var(--fw-border));
    background: color-mix(in srgb, var(--fw-sidebar-hover) 55%, transparent);
}

.fw-sidebar :deep(.fw-menu-icon--circle) {
    border-radius: 50%;
}

.fw-sidebar :deep(.fw-menu-icon--rounded) {
    border-radius: 0.475rem;
}

.fw-sidebar :deep(.fw-menuitem-active .fw-menu-icon--circle),
.fw-sidebar :deep(.fw-menuitem-active .fw-menu-icon--rounded),
.fw-sidebar :deep(.fw-panelmenu-panel.fw-menuitem-active .p-panelmenu-header-link .fw-menu-icon--circle),
.fw-sidebar :deep(.fw-panelmenu-panel.fw-menuitem-active .p-panelmenu-header-link .fw-menu-icon--rounded),
.fw-sidebar :deep(.fw-sidebar-collapsed-btn-active .fw-menu-icon--circle),
.fw-sidebar :deep(.fw-sidebar-collapsed-btn-active .fw-menu-icon--rounded) {
    background: var(--fw-sidebar-active-bg);
    border-color: color-mix(in srgb, var(--fw-sidebar-active-indicator, var(--fw-accent)) 35%, var(--fw-sidebar-border, var(--fw-border)));
}

.fw-sidebar :deep(.fw-menuitem-active .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.fw-panelmenu-panel.fw-menuitem-active .p-panelmenu-header-link .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
.fw-sidebar :deep(.fw-sidebar-collapsed-btn-active .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-icon-active, var(--fw-accent));
}

.fw-sidebar.fw-sidebar-collapsed {
    max-width: var(--fw-sidebar-collapsed-width);
}

.fw-sidebar-brand {
    flex-shrink: 0;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-height: var(--fw-header-height, 56px);
    padding: 0.5rem 0.75rem 0.5rem 1rem;
    border-bottom: 1px solid var(--fw-sidebar-border, var(--fw-border));
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
    position: relative;
    z-index: 2;
}

.fw-sidebar-brand-inner {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    min-width: 0;
    flex: 1;
}

.fw-sidebar-brand-inner--logo-only {
    justify-content: flex-start;
}

.fw-sidebar-brand-collapsed {
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1;
    min-width: 0;
}

.fw-logo {
    width: 36px;
    height: 36px;
    border-radius: 0.475rem;
    background: linear-gradient(135deg, #f1416c 0%, #d9214e 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #fff;
    font-weight: 700;
    font-size: 13px;
    letter-spacing: -0.02em;
    box-shadow: 0 4px 12px -4px rgba(241, 65, 108, 0.45);
    flex-shrink: 0;
}

.fw-logo--compact {
    width: 36px;
    height: 36px;
    font-size: 12px;
}

.fw-brand {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
}

.fw-app-name {
    font-size: 1.05rem;
    font-weight: 600;
    letter-spacing: -0.01em;
    color: var(--fw-sidebar-text);
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.fw-app-sub {
    font-size: 11px;
    color: var(--fw-sidebar-text-muted);
    font-weight: 500;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/* Tombol di tepi vertikal antara sidebar & header */
.fw-sidebar-collapse-toggle {
    position: absolute;
    top: 50%;
    right: 0;
    transform: translate(50%, -50%);
    z-index: 30;
    width: 1.75rem;
    height: 1.75rem;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0.375rem;
    border: 1px solid var(--fw-border, #e2e8f0);
    background: var(--fw-bg2, #ffffff);
    color: var(--fw-text-muted, #64748b);
    box-shadow:
        0 1px 2px rgba(15, 23, 42, 0.06),
        0 2px 6px rgba(15, 23, 42, 0.08);
    cursor: pointer;
    transition:
        background 0.15s ease,
        color 0.15s ease,
        box-shadow 0.15s ease,
        border-color 0.15s ease;
}

.fw-sidebar-collapse-toggle__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 1px;
    line-height: 1;
}

.fw-sidebar-collapse-toggle__icon .pi {
    font-size: 0.625rem;
    font-weight: 700;
}

.fw-sidebar-collapse-toggle__bar {
    width: 2px;
    height: 0.7rem;
    border-radius: 1px;
    background: currentColor;
    opacity: 0.5;
    flex-shrink: 0;
}

.fw-sidebar-collapse-toggle:hover {
    color: var(--fw-text, #334155);
    background: var(--fw-bg2, #ffffff);
    border-color: color-mix(in srgb, var(--fw-border, #e2e8f0) 70%, var(--fw-text-muted, #64748b));
    box-shadow:
        0 2px 4px rgba(15, 23, 42, 0.08),
        0 4px 10px rgba(15, 23, 42, 0.1);
}

.fw-sidebar-collapse-toggle:focus-visible {
    outline: 2px solid var(--fw-accent, #3b82f6);
    outline-offset: 2px;
}

.fw-sidebar-header {
    flex-shrink: 0;
    padding: 0.35rem 0.5rem 0.35rem 0.75rem;
    border-bottom: 1px solid var(--fw-sidebar-border, var(--fw-border));
    display: flex;
    align-items: center;
    gap: 0.5rem;
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
}

.fw-sidebar-header-search {
    flex: 1;
    min-width: 0;
    padding-right: 0.5rem;
}

.fw-sidebar-header-search :deep(.fw-sidebar-header-tree-actions-addon.p-inputgroupaddon) {
    width: auto;
    min-width: auto;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.1rem;
    padding-inline: 0.2rem;
}

.fw-sidebar-header .fw-sidebar-toggle {
    margin-left: auto;
    flex-shrink: 0;
}

/*
 * Input cari menu: jangan pakai --fw-bg2 / form konten (sering putih).
 * Override juga html:not(.p-dark) .p-inputtext agar teks sidebar tetap terbaca.
 */
.fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext),
.fw-sidebar .fw-sidebar-header-search :deep(.p-inputgroupaddon),
html:not(.p-dark) .fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext),
html:not(.p-dark) .fw-sidebar .fw-sidebar-header-search :deep(.p-inputgroupaddon),
html.p-dark .fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext),
html.p-dark .fw-sidebar .fw-sidebar-header-search :deep(.p-inputgroupaddon) {
    background: var(--fw-sidebar-hover);
    border-color: var(--fw-sidebar-border, var(--fw-border));
    color: var(--fw-sidebar-text);
}

.fw-sidebar .fw-sidebar-header-search :deep(.p-inputgroupaddon) {
    min-width: 1rem;
    width: 30px;
    color: var(--fw-sidebar-text-muted);
    box-shadow: none;
}

/* Tombol buka/tutup grup: kotak sama sisi agar hover tetap lingkaran, bukan kapsul. */
.fw-sidebar .fw-sidebar-header-search :deep(.fw-sidebar-header-tree-actions-addon.p-inputgroupaddon) {
    width: auto;
    min-width: 2.5rem;
    padding-inline: 0.35rem;
    justify-content: center;
}

.fw-sidebar .fw-sidebar-header-search :deep(.fw-sidebar-header-tree-actions-addon .p-button) {
    width: 1.75rem;
    height: 1.75rem;
    min-width: 1.75rem;
    max-height: 1.75rem;
    padding: 0;
    border-radius: 50%;
    align-self: center;
    aspect-ratio: 1;
    flex: 0 0 auto;
}

.fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext) {
    flex: 1;
    min-width: 0;
}

.fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext::placeholder) {
    color: var(--fw-sidebar-text-muted);
    opacity: 1;
}

.fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext:enabled:focus),
html:not(.p-dark) .fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext:enabled:focus),
html.p-dark .fw-sidebar .fw-sidebar-header-search :deep(.p-inputtext:enabled:focus) {
    background: color-mix(in srgb, var(--fw-sidebar-hover) 70%, var(--fw-sidebar-active-indicator, var(--fw-accent)) 12%);
    border-color: var(--fw-sidebar-active-indicator, var(--fw-accent));
    color: var(--fw-sidebar-text);
    box-shadow: none;
}

.fw-sidebar-toggle {
    color: var(--fw-sidebar-text-muted);
}

.fw-sidebar-toggle:hover {
    color: var(--fw-sidebar-text);
    background: var(--fw-sidebar-hover);
}

/* Tombol di sidebar ikut theme */
.fw-sidebar :deep(.p-button) {
    color: var(--fw-sidebar-text-muted);
}
.fw-sidebar :deep(.p-button:hover) {
    color: var(--fw-sidebar-text);
    background: var(--fw-sidebar-hover);
}

.fw-sidebar-nav {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    /* Tanpa padding atas: label sticky menempel di tepi scroll, item tidak muncul di celah bawah kolom cari. */
    padding: 0 0.65rem 0.75rem;
    position: relative;
}

/* Scrollbar navigasi sidebar — selaras warna tema sidebar */
.fw-sidebar-nav,
.fw-sidebar-nav-collapsed {
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--fw-sidebar-text-muted) 50%, transparent) transparent;
    -webkit-overflow-scrolling: touch;
}

.fw-sidebar-nav::-webkit-scrollbar,
.fw-sidebar-nav-collapsed::-webkit-scrollbar {
    width: 6px;
}

.fw-sidebar-nav::-webkit-scrollbar-track,
.fw-sidebar-nav-collapsed::-webkit-scrollbar-track {
    background: transparent;
    margin: 0.35rem 0;
}

.fw-sidebar-nav::-webkit-scrollbar-thumb,
.fw-sidebar-nav-collapsed::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--fw-sidebar-text-muted) 42%, transparent);
    border-radius: 99px;
    border: 2px solid transparent;
    background-clip: padding-box;
}

.fw-sidebar-nav::-webkit-scrollbar-thumb:hover,
.fw-sidebar-nav-collapsed::-webkit-scrollbar-thumb:hover {
    background: color-mix(
        in srgb,
        var(--fw-sidebar-icon-active, var(--fw-accent)) 60%,
        transparent
    );
    background-clip: padding-box;
}

.fw-sidebar-nav::-webkit-scrollbar-thumb:active,
.fw-sidebar-nav-collapsed::-webkit-scrollbar-thumb:active {
    background: color-mix(
        in srgb,
        var(--fw-sidebar-active-indicator, var(--fw-accent)) 75%,
        transparent
    );
    background-clip: padding-box;
}

/* ── Section header (gaya label Metronic: USER / APPS) ── */
.fw-sidebar-section {
    margin-bottom: 0.15rem;
}

.fw-sidebar-section:not(:first-child) {
    margin-top: 0.5rem;
    padding-top: 0.15rem;
    border-top: none;
}

.fw-sidebar-section-sticky-sentinel {
    height: 1px;
    margin-bottom: -1px;
    width: 100%;
    pointer-events: none;
    visibility: hidden;
}

.fw-sidebar-section-brand {
    display: flex;
    align-items: center;
    gap: 0.35rem;
    width: 100%;
    margin: 0;
    padding: 0.65rem 0.5rem 0.65rem 0.5rem;
    border: none;
    border-radius: 0;
    background: transparent;
    font-family: var(--fw-font);
    font-size: 0.7rem;
    font-weight: 600;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    text-align: left;
    color: var(--fw-sidebar-section-text, var(--fw-sidebar-text-muted));
    cursor: pointer;
    transition:
        color 0.2s ease,
        background-color 0.2s ease;
    position: sticky;
    top: 0;
    z-index: 4;
    overflow: visible;
}

.fw-sidebar-section-brand--stuck {
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
    margin-inline: -0.65rem;
    padding-inline: calc(0.5rem + 0.65rem);
    width: calc(100% + 1.3rem);
    top: 0;
}

.fw-sidebar-section-brand:hover {
    color: var(--fw-sidebar-text-muted);
}

.fw-sidebar-section-brand--stuck:hover {
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
}

.fw-sidebar-section-brand:focus-visible {
    outline: 2px solid var(--fw-sidebar-active-indicator, var(--fw-accent));
    outline-offset: 2px;
    border-radius: 0.35rem;
}

.fw-sidebar-section-brand--open {
    color: var(--fw-sidebar-text-muted);
}

.fw-sidebar-section-brand-label {
    flex: 1;
    min-width: 0;
    line-height: 1.25;
}

/* Animasi buka/tutup isi grup (PanelMenu) */
.fw-sidebar-section-body {
    display: grid;
    grid-template-rows: 1fr;
    transition: grid-template-rows 0.28s cubic-bezier(0.4, 0, 0.2, 1);
}

.fw-sidebar-section-body--collapsed {
    grid-template-rows: 0fr;
}

.fw-sidebar-section-body-inner {
    overflow: hidden;
    min-height: 0;
}

/* ── Styling seperti referensi: putih bersih, section headers uppercase ── */
:deep(.fw-panelmenu) {
    border: none;
    background: transparent;
}

:deep(.fw-panelmenu .p-panelmenu-root-list),
:deep(.fw-panelmenu .p-panelmenu-content-container),
:deep(.fw-panelmenu .p-panelmenu-content-wrapper) {
    background: transparent;
}

:deep(.fw-panelmenu .p-panelmenu-panel) {
    border: none;
    font-size: var(--fw-font-size-sm);
    padding: 0;
    background: transparent;
}

:deep(.fw-panelmenu .p-panelmenu-header) {
    border: none;
    background: transparent;
}

:deep(.fw-panelmenu .p-panelmenu-header-content) {
    background: transparent;
    border: none;
    border-radius: 0.475rem;
    overflow: hidden;
    transition: background-color 0.2s, color 0.2s;
}

:deep(.fw-panelmenu .p-panelmenu-header-content:hover) {
    background: var(--fw-sidebar-hover);
}

:deep(.fw-panelmenu .p-panelmenu-header-link),
:deep(.fw-panelmenu .p-panelmenu-item-link) {
    color: var(--fw-sidebar-text);
    font-family: var(--fw-font);
    font-size: var(--fw-sidebar-font-size, var(--fw-font-size-md));
    font-weight: 500;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    width: 100%;
    padding: 0.55rem 0.75rem 0.55rem 0.85rem;
    border-radius: 0.475rem;
    margin: 0;
    background: transparent;
}

/*
 * Folder root menu — sibling langsung di .p-panelmenu (PV4 tidak pakai .p-panelmenu-root-list).
 * Sejajarkan dengan .fw-menuitem-leaf: slot titik ::before + padding; chevron absolut kanan (bukan flex kiri).
 */
:deep(.fw-panelmenu.p-panelmenu > .p-panelmenu-panel.fw-menuitem-header > .p-panelmenu-header > .p-panelmenu-header-content > .p-panelmenu-header-link),
:deep(.fw-panelmenu > .p-panelmenu-panel.fw-menuitem-header > .p-panelmenu-header > .p-panelmenu-header-content > .p-panelmenu-header-link) {
    position: relative;
    padding-left: 1.15rem;
    padding-right: 1.75rem;
    font-weight: 400;
}

:deep(.fw-panelmenu.p-panelmenu > .p-panelmenu-panel.fw-menuitem-header > .p-panelmenu-header > .p-panelmenu-header-content > .p-panelmenu-header-link::before),
:deep(.fw-panelmenu > .p-panelmenu-panel.fw-menuitem-header > .p-panelmenu-header > .p-panelmenu-header-content > .p-panelmenu-header-link::before) {
    content: '';
    position: absolute;
    left: 0.35rem;
    top: 50%;
    width: 6px;
    height: 6px;
    margin-top: -3px;
    border-radius: 50%;
    background: transparent;
    pointer-events: none;
}

:deep(.fw-panelmenu.p-panelmenu > .p-panelmenu-panel.fw-menuitem-header .fw-submenu-icon),
:deep(.fw-panelmenu > .p-panelmenu-panel.fw-menuitem-header .fw-submenu-icon) {
    position: absolute;
    right: 0.75rem;
    top: 50%;
    transform: translateY(-50%);
    order: unset;
    margin-left: 0;
    font-size: 0.5rem;
    line-height: 1;
    width: 0.5rem;
    height: 0.5rem;
    flex-shrink: 0;
    color: var(--fw-sidebar-text-muted);
}

/* Header (folder): uppercase, bold — background theme-aware */
:deep(.fw-panelmenu .fw-menuitem-header .p-panelmenu-header-content:hover) {
    background: var(--fw-sidebar-hover);
}
:deep(.fw-panelmenu .fw-menuitem-header .p-panelmenu-header-link),
:deep(.fw-panelmenu .fw-menuitem-header [class*='headerLink']),
:deep(.fw-panelmenu .p-panelmenu-panel.fw-menuitem-header .p-panelmenu-header-link),
:deep(.fw-panelmenu li.fw-menuitem-header a),
:deep(.fw-panelmenu li.fw-menuitem-header [class*='itemLink']),
:deep(.fw-panelmenu li.fw-menuitem-header [class*='itemLabel']),
:deep(.fw-panelmenu .fw-menuitem-header .p-menuitem-link) {
    font-family: var(--fw-font);
    font-size: var(--fw-sidebar-font-size, var(--fw-font-size-md));
    font-weight: 500;
    text-transform: none;
    letter-spacing: normal;
    color: var(--fw-sidebar-text);
}

/* Leaf bullet icon — kecil */
:deep(.fw-panelmenu .fw-menuitem-leaf .pi-circle-fill),
:deep(.fw-panelmenu li.fw-menuitem-leaf .pi-circle-fill) {
    font-size: 0.5em;
}

/*
 * Leaf (module_id) — root = panel header; nested = PanelMenuSub item-link (PV4: p-panelmenu-item-*).
 * Samakan tipografi, padding slot titik, dan hover background.
 */
:deep(.fw-panelmenu .fw-menuitem-leaf .p-panelmenu-header-content:hover),
:deep(.fw-panelmenu li.fw-menuitem-leaf > .p-panelmenu-item-content:hover),
:deep(.fw-panelmenu .p-panelmenu-item.fw-menuitem-leaf > .p-panelmenu-item-content:hover) {
    background: var(--fw-sidebar-hover);
}

:deep(.fw-panelmenu .fw-menuitem-leaf .p-panelmenu-header-link),
:deep(.fw-panelmenu .fw-menuitem-leaf [class*='headerLink']),
:deep(.fw-panelmenu .p-panelmenu-panel.fw-menuitem-leaf .p-panelmenu-header-link),
:deep(.fw-panelmenu li.fw-menuitem-leaf > .p-panelmenu-item-content > .p-panelmenu-item-link),
:deep(.fw-panelmenu .p-panelmenu-item.fw-menuitem-leaf .p-panelmenu-item-link),
:deep(.fw-panelmenu li.fw-menuitem-leaf a),
:deep(.fw-panelmenu li.fw-menuitem-leaf [class*='itemLink']),
:deep(.fw-panelmenu li.fw-menuitem-leaf [class*='itemLabel']) {
    font-family: var(--fw-font);
    font-size: var(--fw-sidebar-font-size, var(--fw-font-size-md));
    font-weight: 400;
    text-transform: none;
    letter-spacing: normal;
    color: var(--fw-sidebar-text);
    position: relative;
    /* Slot titik aktif — ikon tidak bergeser saat item dipilih */
    padding-left: 1.15rem;
}

/* Titik indikator: root (header-link) + nested (item-link) */
:deep(.fw-panelmenu .fw-menuitem-leaf .p-panelmenu-header-link::before),
:deep(.fw-panelmenu .p-panelmenu-panel.fw-menuitem-leaf .p-panelmenu-header-link::before),
:deep(.fw-panelmenu li.fw-menuitem-leaf > .p-panelmenu-item-content > .p-panelmenu-item-link::before),
:deep(.fw-panelmenu .p-panelmenu-item.fw-menuitem-leaf .p-panelmenu-item-link::before),
:deep(.fw-panelmenu li.fw-menuitem-leaf .p-panelmenu-item-link::before) {
    content: '';
    position: absolute;
    left: 0.35rem;
    top: 50%;
    width: 6px;
    height: 6px;
    margin-top: -3px;
    border-radius: 50%;
    background: transparent;
    pointer-events: none;
}

/* Nested non-leaf: padding kanan untuk chevron; jangan kecilkan font leaf */
:deep(.fw-panelmenu .p-panelmenu-item:not(.fw-menuitem-leaf) > .p-panelmenu-item-content > .p-panelmenu-item-link) {
    padding-right: 0.4rem;
}


/* Ikon submenu nested folder — flex kanan; root pakai aturan absolut di atas */
.fw-submenu-icon,
:deep(.fw-panelmenu .fw-submenu-icon) {
    order: 999;
    margin-left: auto;
    font-size: 0.5rem;
    line-height: 1;
    width: 0.5rem;
    height: 0.5rem;
    color: var(--fw-sidebar-text-muted);
    flex-shrink: 0;
}

:deep(.fw-panelmenu .p-panelmenu-header-link .p-icon:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-header-link [class*='headerIcon']:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-header-link .p-menuitem-icon:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-icon);
    width: var(--fw-sidebar-icon-size, 1.125rem);
    font-size: var(--fw-sidebar-icon-size, 1.125rem);
    flex-shrink: 0;
}

/* Submenu content: background transparent, theme-aware */
:deep(.fw-panelmenu .p-panelmenu-content) {
    background: transparent;
    border: none;
}

:deep(.fw-panelmenu .p-panelmenu-panel .p-panelmenu-panel .p-panelmenu-content) {
    padding-left: 0.35rem;
    margin-left: 1.35rem;
    border-left: 1px dashed var(--fw-sidebar-border, var(--fw-border));
}

:deep(.fw-panelmenu .p-panelmenu-item) {
    margin: 1px 0;
    background: transparent;
}

:deep(.fw-panelmenu .p-panelmenu-item-content) {
    background: transparent;
    border-radius: 0.475rem;
    overflow: hidden;
}

/* Nested item link dasar (PV4: p-panelmenu-item-link) */
:deep(.fw-panelmenu .p-panelmenu-item-link) {
    font-family: var(--fw-font);
    font-size: var(--fw-sidebar-font-size, var(--fw-font-size-md));
    font-weight: 500;
    text-transform: none;
    letter-spacing: normal;
    color: var(--fw-sidebar-text);
    background: transparent;
    padding: 0.55rem 0.75rem;
    border-radius: 0.475rem;
    transition: background-color 0.2s, color 0.2s;
    display: flex;
    align-items: center;
    gap: 0.65rem;
    width: 100%;
    position: relative;
}

/* Leaf nested — override setelah dasar item-link (font/padding = leaf root) */
:deep(.fw-panelmenu li.fw-menuitem-leaf > .p-panelmenu-item-content > .p-panelmenu-item-link),
:deep(.fw-panelmenu .p-panelmenu-item.fw-menuitem-leaf > .p-panelmenu-item-content > .p-panelmenu-item-link) {
    font-weight: 400;
    text-transform: none;
    letter-spacing: normal;
    color: var(--fw-sidebar-text);
    position: relative;
    padding: 0.55rem 0.75rem 0.55rem 1.15rem;
}

:deep(.fw-panelmenu .p-panelmenu-item-content:hover) {
    background: var(--fw-sidebar-hover);
}

:deep(.fw-panelmenu .p-panelmenu-item-link:hover) {
    background: transparent;
    color: var(--fw-sidebar-text);
}

/* Item aktif — latar abu Metronic + titik biru kiri */
:deep(.fw-panelmenu .fw-menuitem-active > .p-panelmenu-header-content),
:deep(.fw-panelmenu .fw-menuitem-active .p-panelmenu-header-content) {
    background: var(--fw-sidebar-active-bg) !important;
    border-radius: 0.475rem;
}

:deep(.fw-panelmenu .fw-menuitem-active .p-panelmenu-header-link),
:deep(.fw-panelmenu .fw-menuitem-active .p-panelmenu-item-link),
:deep(.fw-panelmenu li.fw-menuitem-active > .p-panelmenu-item-content > .p-panelmenu-item-link),
:deep(.fw-panelmenu .p-panelmenu-item-link[aria-current='page']) {
    background: transparent;
    color: var(--fw-sidebar-active-text);
    font-weight: 500;
}

:deep(.fw-panelmenu .fw-menuitem-active > .p-panelmenu-item-content),
:deep(.fw-panelmenu li.fw-menuitem-leaf.fw-menuitem-active > .p-panelmenu-item-content),
:deep(.fw-panelmenu .p-panelmenu-item.p-focus > .p-panelmenu-item-content),
:deep(.fw-panelmenu .p-panelmenu-item.p-menuitem-active > .p-panelmenu-item-content) {
    background: var(--fw-sidebar-active-bg);
    border-radius: 0.475rem;
}

:deep(.fw-panelmenu .fw-menuitem-leaf.fw-menuitem-active .p-panelmenu-header-link::before),
:deep(.fw-panelmenu .fw-menuitem-active.fw-menuitem-leaf .p-panelmenu-header-link::before),
:deep(.fw-panelmenu .p-panelmenu-panel.fw-menuitem-leaf.fw-menuitem-active .p-panelmenu-header-link::before),
:deep(.fw-panelmenu li.fw-menuitem-leaf.fw-menuitem-active > .p-panelmenu-item-content > .p-panelmenu-item-link::before),
:deep(.fw-panelmenu .p-panelmenu-item.fw-menuitem-leaf.fw-menuitem-active .p-panelmenu-item-link::before) {
    background: var(--fw-sidebar-active-indicator, var(--fw-accent));
}

/* Aktif: ikon accent — kecuali warna ikon khusus */
:deep(.fw-panelmenu .fw-menuitem-active .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .fw-menuitem-active i:not(.fw-menu-icon--custom-color):not(.fw-submenu-icon)),
:deep(.fw-panelmenu .fw-menuitem-active [class*='itemIcon']:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .fw-menuitem-active .p-panelmenu-item-icon:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-item-link[aria-current='page'] .p-panelmenu-item-icon:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-panel.fw-menuitem-active .p-panelmenu-header-link .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-icon-active, var(--fw-accent));
}

:deep(.fw-panelmenu .p-panelmenu-item-icon:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-menuitem-icon:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-icon);
    width: var(--fw-sidebar-icon-size, 1.125rem);
    font-size: var(--fw-sidebar-icon-size, 1.125rem);
    flex-shrink: 0;
}

/*
 * Hover: ikon mengikuti warna font/label menu (root header-link & nested item-link).
 * Lewati .fw-menu-icon--custom-color (hex / severity dari meta ikon).
 */
:deep(.fw-panelmenu .p-panelmenu-header-content:hover .p-panelmenu-header-link .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-header-content:hover .p-panelmenu-header-link > i:not(.fw-menu-icon--custom-color):not(.fw-submenu-icon)),
:deep(.fw-panelmenu .p-panelmenu-header-link:hover .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-header-link:hover > i:not(.fw-menu-icon--custom-color):not(.fw-submenu-icon)),
:deep(.fw-panelmenu .p-panelmenu-header-link:hover .p-panelmenu-header-icon:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-item-content:hover .p-panelmenu-item-link .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-item-content:hover .p-panelmenu-item-link > i:not(.fw-menu-icon--custom-color):not(.fw-submenu-icon)),
:deep(.fw-panelmenu .p-panelmenu-item-content:hover .p-panelmenu-item-link .p-panelmenu-item-icon:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-item-link:hover .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
:deep(.fw-panelmenu .p-panelmenu-item-link:hover > i:not(.fw-menu-icon--custom-color):not(.fw-submenu-icon)),
:deep(.fw-panelmenu .p-panelmenu-item-link:hover .p-panelmenu-item-icon:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-text);
}

/* Sembunyikan SVG default (kita pakai slot PrimeIcons) */
:deep(.fw-panelmenu .p-panelmenu-header-link svg),
:deep(.fw-panelmenu [data-pc-section='submenuicon'] svg) {
    display: none;
}

.fw-sidebar :deep(.p-panelmenu) {
    gap: 0;
}

/* ── Collapsed: strip ikon (PanelMenu disembunyikan; lihat nav kedua di template) ── */
.fw-sidebar-nav-collapsed {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    padding: 0.5rem 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.25rem;
}

.fw-sidebar-collapsed-section {
    width: 100%;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.125rem;
}

.fw-sidebar-collapsed-item {
    width: 100%;
    display: flex;
    justify-content: center;
}

.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger.p-button) {
    width: 2.875rem;
    height: 2.875rem;
    flex-shrink: 0;
    transition:
        background-color 0.2s ease,
        color 0.2s ease,
        box-shadow 0.2s ease;
}

.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger .p-button-icon) {
    font-size: 1.2rem;
    line-height: 1;
}

/* Folder / grup: ikon lebih besar & tegas (PrimeIcons merespons font-weight) */
.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-btn-folder .p-button-icon) {
    font-size: 1.2rem;
    font-weight: 500;
    color: var(--fw-sidebar-icon);
}

.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger:not(.fw-sidebar-collapsed-btn-folder) .p-button-icon) {
    font-weight: 500;
    color: var(--fw-sidebar-icon);
}

.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger.p-button:hover) {
    background: var(--fw-sidebar-hover) !important;
    color: var(--fw-sidebar-text) !important;
}

/* Hover collapsed: ikon ikut warna teks, kecuali warna khusus */
.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger.p-button:hover .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger.p-button:hover i:not(.fw-menu-icon--custom-color)),
.fw-sidebar-nav-collapsed :deep(.fw-sidebar-collapsed-trigger.p-button:hover .p-button-icon:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-text) !important;
}

.fw-sidebar-collapsed-btn-active {
    background: var(--fw-sidebar-active-bg) !important;
    color: var(--fw-sidebar-active-text) !important;
    box-shadow: none;
}

.fw-sidebar-collapsed-btn-active :deep(.fw-menu-icon__glyph:not(.fw-menu-icon--custom-color)),
.fw-sidebar-collapsed-btn-active :deep(i:not(.fw-menu-icon--custom-color)),
.fw-sidebar-collapsed-btn-active :deep(.p-button-icon:not(.fw-menu-icon--custom-color)) {
    color: var(--fw-sidebar-icon-active, var(--fw-accent)) !important;
    font-weight: 500;
}
</style>

<!-- TieredMenu di-portal ke body; selector tidak boleh scoped -->
<style>
/*
 * Posisi fixed + left diatur dari JS (tepat di kanan border sidebar).
 * Caret: --fw-flyout-caret-top diset di positionCollapsedFlyout().
 */
/* Sampai posisi custom diterapkan: sembunyikan (PrimeVue alignOverlay sempat salah satu frame) */
.fw-sidebar-tiered-flyout-root.p-tieredmenu.p-component.p-tieredmenu-overlay:not(.fw-sidebar-flyout-position-ready) {
    opacity: 0 !important;
    visibility: hidden !important;
    pointer-events: none !important;
}

.fw-sidebar-tiered-flyout-root.p-tieredmenu.p-component.p-tieredmenu-overlay {
    --fw-flyout-caret-top: 50%;
    min-width: 15rem;
    max-width: min(28rem, 94vw);
    overflow: visible;
    position: fixed;
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
    border: 1px solid var(--fw-border);
    border-radius: 12px;
    padding: 0.4rem 0;
    box-shadow:
        0 1px 2px rgba(15, 23, 42, 0.05),
        0 8px 20px -4px rgba(15, 23, 42, 0.1),
        0 20px 44px -12px rgba(15, 23, 42, 0.14);
    border-top: 2px solid var(--fw-accent);
}

/* Caret ke kiri (menuju sidebar), seperti bubble komentar */
.fw-sidebar-tiered-flyout-root.p-tieredmenu.p-component.p-tieredmenu-overlay::before {
    content: '';
    position: absolute;
    left: 0;
    top: var(--fw-flyout-caret-top);
    z-index: 2;
    transform: translate(calc(-100% + 1px), -50%);
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 9px 10px 9px 0;
    border-color: transparent var(--fw-border) transparent transparent;
    pointer-events: none;
}

.fw-sidebar-tiered-flyout-root.p-tieredmenu.p-component.p-tieredmenu-overlay::after {
    content: '';
    position: absolute;
    left: 0;
    top: var(--fw-flyout-caret-top);
    z-index: 3;
    transform: translate(calc(-100% + 2px), -50%);
    width: 0;
    height: 0;
    border-style: solid;
    border-width: 8px 9px 8px 0;
    border-color: transparent var(--fw-bg-sidebar) transparent transparent;
    pointer-events: none;
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-root-list {
    max-height: min(72vh, 38rem);
    overflow-y: auto;
    overflow-x: hidden;
    padding: 0.15rem 0.25rem;
    gap: 0.125rem;
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, var(--fw-sidebar-text-muted) 45%, transparent) transparent;
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-root-list::-webkit-scrollbar {
    width: 6px;
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-root-list::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, var(--fw-sidebar-text-muted) 40%, transparent);
    border-radius: 99px;
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-root-list::-webkit-scrollbar-thumb:hover {
    background: color-mix(
        in srgb,
        var(--fw-sidebar-icon-active, var(--fw-accent)) 55%,
        transparent
    );
}

.p-dark .fw-sidebar-tiered-flyout-root.p-tieredmenu.p-component.p-tieredmenu-overlay {
    box-shadow:
        0 1px 0 0 rgba(148, 163, 184, 0.12),
        0 8px 24px -4px rgba(0, 0, 0, 0.45),
        0 24px 48px -12px rgba(0, 0, 0, 0.55);
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-link,
.fw-sidebar-tiered-flyout-root .p-menuitem-link {
    color: var(--fw-sidebar-text);
    border-radius: 8px;
    padding: 0.5rem 0.65rem;
    margin: 0.05rem 0.2rem;
    gap: 0.6rem;
    transition:
        background-color 0.15s ease,
        color 0.15s ease;
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-label,
.fw-sidebar-tiered-flyout-root .p-menuitem-text {
    font-size: var(--fw-sidebar-font-size, var(--fw-font-size-md));
    line-height: 1.35;
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-icon,
.fw-sidebar-tiered-flyout-root .p-menuitem-icon,
.fw-sidebar-tiered-flyout-root .fw-menu-icon__glyph {
    color: var(--fw-sidebar-icon, var(--fw-sidebar-text-muted));
    font-size: var(--fw-sidebar-icon-size, 1.125rem);
    width: var(--fw-sidebar-icon-size, 1.125rem);
    flex-shrink: 0;
}

.fw-sidebar-tiered-flyout-root li.fw-menuitem-header .p-tieredmenu-item-link,
.fw-sidebar-tiered-flyout-root li.fw-menuitem-header .p-menuitem-link {
    font-weight: 700;
    font-size: var(--fw-font-size-sm);
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--fw-sidebar-text);
}

.fw-sidebar-tiered-flyout-root li.fw-menuitem-header .p-tieredmenu-item-icon,
.fw-sidebar-tiered-flyout-root li.fw-menuitem-header .p-menuitem-icon {
    font-weight: 700;
    font-size: 1.1rem;
    color: var(--fw-sidebar-text);
}

.fw-sidebar-tiered-flyout-root li.fw-menuitem-leaf .p-tieredmenu-item-link,
.fw-sidebar-tiered-flyout-root li.fw-menuitem-leaf .p-menuitem-link {
    font-weight: 400;
    text-transform: none;
    letter-spacing: normal;
}

.fw-sidebar-tiered-flyout-root li.fw-menuitem-active .p-tieredmenu-item-link,
.fw-sidebar-tiered-flyout-root li.fw-menuitem-active .p-menuitem-link,
.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-link.p-tieredmenu-item-link-active {
    background: var(--fw-success-soft);
    color: var(--fw-success);
}

.fw-sidebar-tiered-flyout-root li.fw-menuitem-active .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root li.fw-menuitem-active .p-tieredmenu-item-icon:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root li.fw-menuitem-active .p-menuitem-icon:not(.fw-menu-icon--custom-color) {
    color: var(--fw-success);
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-link:not(.p-disabled):hover,
.fw-sidebar-tiered-flyout-root .p-menuitem-link:not(.p-disabled):hover {
    background: var(--fw-sidebar-hover);
    color: var(--fw-sidebar-text);
}

/* Flyout hover: ikon ikut warna teks, kecuali warna khusus */
.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-link:not(.p-disabled):hover .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-link:not(.p-disabled):hover > i:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root .p-tieredmenu-item-link:not(.p-disabled):hover .p-tieredmenu-item-icon:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root .p-menuitem-link:not(.p-disabled):hover .fw-menu-icon__glyph:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root .p-menuitem-link:not(.p-disabled):hover > i:not(.fw-menu-icon--custom-color),
.fw-sidebar-tiered-flyout-root .p-menuitem-link:not(.p-disabled):hover .p-menuitem-icon:not(.fw-menu-icon--custom-color) {
    color: var(--fw-sidebar-text);
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-submenu {
    background: var(--fw-sidebar-background, var(--fw-bg-sidebar));
    border: 1px solid var(--fw-border);
    border-radius: 10px;
    padding: 0.35rem 0;
    margin-top: -0.25rem;
    box-shadow:
        0 4px 12px rgba(15, 23, 42, 0.08),
        0 12px 28px -6px rgba(15, 23, 42, 0.12);
}

.p-dark .fw-sidebar-tiered-flyout-root .p-tieredmenu-submenu {
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.5);
}

.fw-sidebar-tiered-flyout-root .p-tieredmenu-submenu-icon {
    color: var(--fw-sidebar-text-muted);
    opacity: 0.85;
}
</style>
