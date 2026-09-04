import { markRaw } from 'vue';
import { defineStore } from 'pinia';
import ModulePlaceholder from '@/components/ModulePlaceholder.vue';
import { useSwal } from '@/composables/useSwal';
import { iconSeverityToPrimeflexClass, parseIconField } from '@/utils/iconField';
import { normalizeIconClasses, normalizeMenuIcon } from '@/utils/fwIcons';
import { useAuthStore } from '@/stores/auth';
import { useFilterPanelStore } from '@/stores/filterPanel';
import { headerTabsPrefsFromAuthConfig } from '@/utils/fwHeaderTabsAppearance';
import { resolveModuleModalOptions } from '@/utils/fwModuleModal';
import { isModuleTabClosable, resolveHomeModuleId } from '@/utils/fwStartupModule';
import { fwMenuTokenDisplayLabel } from '@/composables/useMenuTree';
import { loadFwModuleComponent } from 'virtual:fw-module-index';

/** Hapus state panel filter tab yang ditutup. */
function cleanupFilterPanelTab(tabId) {
    if (!tabId) {
        return;
    }
    useFilterPanelStore().cleanup(tabId);
}

/**
 * Apakah string layak jadi judul tab (bukan kosong / bukan sekadar module_id).
 * @param {unknown} name
 * @param {string} moduleId
 */
function isUsableModuleTitle(name, moduleId) {
    const t = String(name ?? '').trim();
    if (!t) {
        return false;
    }
    return t !== String(moduleId ?? '').trim();
}

/**
 * Judul tab/modal: name dari boot/pemanggil, strip token `030;Label`, fallback humanize id.
 * @param {Record<string, unknown>|null|undefined} module
 */
function moduleTabLabel(module) {
    const id = String(module?.module_id ?? '').trim();
    const raw = module?.name ?? module?.label ?? '';
    const fromToken = fwMenuTokenDisplayLabel(raw);
    if (isUsableModuleTitle(fromToken, id)) {
        return fromToken;
    }
    if (id) {
        return id
            .split(/[-_]/)
            .filter(Boolean)
            .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
            .join(' ');
    }

    return fromToken || 'Modul';
}

/**
 * Resolve moduleOrId ke objek modul lengkap (name/icon/meta dari boot bila perlu).
 * Pemanggilan `openModule('id')` dari modul lain sering tanpa `name` — lengkapi dari auth.modules.
 */
function resolveModule(moduleOrId) {
    if (moduleOrId == null) {
        return null;
    }

    /** @type {Record<string, unknown>|null} */
    let input = null;
    if (typeof moduleOrId === 'object') {
        if (moduleOrId.module_id) {
            input = moduleOrId;
        } else if (moduleOrId.module) {
            return resolveModule(moduleOrId.module);
        } else {
            return null;
        }
    } else {
        const id = String(moduleOrId ?? '').trim();
        if (!id) {
            return null;
        }
        input = { module_id: id };
    }

    const id = String(input.module_id ?? '').trim();
    if (!id) {
        return null;
    }

    const auth = useAuthStore();
    const fromMenu = findAuthModuleById(auth.modules, id);
    const callerHasTitle = isUsableModuleTitle(input.name ?? input.label, id);

    const merged = {
        ...(fromMenu && typeof fromMenu === 'object' ? fromMenu : {}),
        ...input,
        module_id: id,
    };

    if (callerHasTitle) {
        merged.name = input.name ?? input.label;
    } else if (fromMenu && isUsableModuleTitle(fromMenu.name, id)) {
        merged.name = fromMenu.name;
    } else if (!isUsableModuleTitle(merged.name, id)) {
        merged.name = fromMenu?.name ?? input.name ?? id;
    }

    if ((merged.icon == null || merged.icon === '') && fromMenu?.icon) {
        merged.icon = fromMenu.icon;
    }
    if ((merged.meta === undefined || merged.meta === null) && fromMenu?.meta != null) {
        merged.meta = fromMenu.meta;
    }
    if ((merged.onview == null || merged.onview === '') && fromMenu?.onview != null) {
        merged.onview = fromMenu.onview;
    }

    return merged;
}

/**
 * Cari modul di auth.modules (flat atau pohon `children`).
 * @param {unknown} nodes
 * @param {string} moduleId
 * @returns {Record<string, unknown>|null}
 */
function findAuthModuleById(nodes, moduleId) {
    if (!moduleId || !Array.isArray(nodes)) {
        return null;
    }
    for (const n of nodes) {
        if (!n || typeof n !== 'object') {
            continue;
        }
        if (String(n.module_id ?? '') === moduleId) {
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

/** Cek modul ada di menu boot user dan masih aktif. */
function isModuleAccessible(moduleId) {
    const auth = useAuthStore();
    const mod = findAuthModuleById(auth.modules, moduleId);
    if (!mod) {
        return false;
    }
    return Number(mod.active ?? 1) !== 0;
}

function getModuleIcon(mod) {
    const { classNames: iconClassPart } = parseIconField(String(mod?.icon ?? ''));
    const raw = normalizeIconClasses(iconClassPart);
    if (!raw) {
        return 'pi pi-fw pi-folder';
    }
    return normalizeMenuIcon(raw);
}

/** Untuk tab / modal: kelas + warna hex atau severity (`|sv:…`) — bentuk ikon tidak per modul. */
function getModuleTabVisual(mod) {
    const { color, severity } = parseIconField(String(mod?.icon ?? ''));
    const icon = getModuleIcon(mod);
    const base = { icon };
    if (color) {
        return { ...base, iconStyle: { color } };
    }
    if (severity) {
        const iconColorClass = iconSeverityToPrimeflexClass(severity);
        return iconColorClass ? { ...base, iconColorClass } : base;
    }
    return base;
}

/** `module_id` → Promise tab id — cegah tab ganda saat `openModule` paralel menunggu load komponen. */
const openModuleInFlight = new Map();

export const useModulesStore = defineStore('modules', {
    state: () => ({
        tabs: [],
        activeTab: null,
        /** `tabId` → async () => boolean — true jika tab boleh ditutup */
        tabCloseGuards: {},
        /**
         * `tabId` → true — pencarian global modul belum dibersihkan (disinkron dari modul; tetap ada jika tab tidak aktif).
         */
        tabPendingGlobalSearch: {},
        modal: {
            visible: false,
            module_id: null,
            label: null,
            icon: null,
            component: null,
            payload: null,
            openKey: 0,
            /** Preset ukuran: sm | md | form | module */
            size: 'module',
            /** Lebar CSS eksplisit (kosong = pakai size). */
            width: '',
            /** Style width efektif untuk Dialog shell. */
            dialogWidth: 'min(1100px, 92vw)',
            /** Tombol maximize pada Dialog shell. */
            maximizable: false,
        },
    }),
    actions: {
        /**
         * Buka modul sebagai tab atau modal.
         * @param {string|object} moduleOrId
         * @param {boolean} asModal
         * @param {object|null} payload Props ke komponen modul
         * @param {boolean} isMultiple Tab baru meski module_id sudah terbuka (hanya mode tab)
         * @param {{ size?: string, width?: string, maximizable?: boolean }|null} modalOpts Ukuran shell modal (hanya asModal)
         * @param {{ activate?: boolean, insertAt?: 'start'|'end' }|null} tabOpts Tab: aktifkan / posisi sisip
         */
        async openModule(
            moduleOrId,
            asModal = false,
            payload = null,
            isMultiple = false,
            modalOpts = null,
            tabOpts = null,
        ) {
            const module = resolveModule(moduleOrId);
            if (!module) return;
            /** false = buka tab home di latar tanpa mengubah URL deep-link. */
            const activate = tabOpts?.activate !== false;
            /** 'start' menaruh dashboard di kiri strip tab. */
            const insertAt = tabOpts?.insertAt === 'start' || tabOpts?.insertAt === 'end'
                ? tabOpts.insertAt
                : null;

            if (!isModuleAccessible(module.module_id)) {
                const { toast } = useSwal();
                toast('Anda tidak memiliki akses ke modul ini.', 'warning');
                return;
            }

            if (asModal) {
                let component;
                try {
                    component = (await loadFwModuleComponent(module.module_id)).default;
                } catch {
                    component = ModulePlaceholder;
                }

                const label = moduleTabLabel(module);
                const modalLayout = resolveModuleModalOptions(module, modalOpts);
                this.modal = {
                    visible: true,
                    module_id: module.module_id,
                    label,
                    ...getModuleTabVisual(module),
                    component: markRaw(component),
                    payload,
                    /** Paksa remount saat buka surat lain di modal. */
                    openKey: Date.now(),
                    size: modalLayout.size,
                    width: modalLayout.width,
                    dialogWidth: modalLayout.dialogWidth,
                    maximizable: modalLayout.maximizable,
                };

                return;
            }

            if (!isMultiple) {
                const existing = this.tabs.find((t) => t.module_id === module.module_id);
                if (existing) {
                    if (activate) {
                        this.activeTab = existing.id;
                    }
                    if (payload !== null && typeof payload === 'object') {
                        existing.payload = { ...(existing.payload ?? {}), ...payload };
                    }
                    /** Perbaiki judul lama yang masih mentah module_id. */
                    const betterLabel = moduleTabLabel(module);
                    if (
                        betterLabel &&
                        (existing.label == null ||
                            String(existing.label).trim() === '' ||
                            String(existing.label).trim() === String(existing.module_id))
                    ) {
                        existing.label = betterLabel;
                        if (module.icon) {
                            Object.assign(existing, getModuleTabVisual(module));
                        }
                    }
                    return;
                }

                const inflight = openModuleInFlight.get(module.module_id);
                if (inflight) {
                    const tabId = await inflight;
                    if (activate) {
                        this.activeTab = tabId;
                    }
                    const tab = this.tabs.find((t) => t.id === tabId);
                    if (tab && payload !== null && typeof payload === 'object') {
                        tab.payload = { ...(tab.payload ?? {}), ...payload };
                    }
                    const betterLabel = moduleTabLabel(module);
                    if (
                        tab &&
                        betterLabel &&
                        (tab.label == null ||
                            String(tab.label).trim() === '' ||
                            String(tab.label).trim() === String(tab.module_id))
                    ) {
                        tab.label = betterLabel;
                        if (module.icon) {
                            Object.assign(tab, getModuleTabVisual(module));
                        }
                    }
                    return;
                }
            }

            const openTabPromise = (async () => {
                const id = `${module.module_id}-${Date.now()}`;

                let component;
                try {
                    component = (await loadFwModuleComponent(module.module_id)).default;
                } catch {
                    component = ModulePlaceholder;
                }

                const label = moduleTabLabel(module);
                const auth = useAuthStore();
                const closable = isModuleTabClosable(
                    module.module_id,
                    module?.onview,
                    resolveHomeModuleId(auth),
                );
                /** Salin dari boot menu / payload `openModule` — dipakai tab bar untuk `meta.confirmOnClose`, dll. */
                const meta = module.meta !== undefined && module.meta !== null ? module.meta : null;
                const tabEntry = {
                    id,
                    module_id: module.module_id,
                    label,
                    closable,
                    meta,
                    ...getModuleTabVisual(module),
                    component: markRaw(component),
                    payload,
                };

                const { newTabPosition } = headerTabsPrefsFromAuthConfig(auth.config);
                /** First-load disisip di kiri agar dashboard selalu tab pertama. */
                const placeStart = insertAt === 'start' || (insertAt == null && newTabPosition === 'left');
                if (placeStart) {
                    this.tabs.unshift(tabEntry);
                } else {
                    this.tabs.push(tabEntry);
                }

                return id;
            })();

            if (!isMultiple) {
                openModuleInFlight.set(module.module_id, openTabPromise);
            }

            try {
                const id = await openTabPromise;
                if (activate) {
                    this.activeTab = id;
                }
            } finally {
                if (!isMultiple) {
                    openModuleInFlight.delete(module.module_id);
                }
            }
        },
        closeModal() {
            this.modal = {
                visible: false,
                module_id: null,
                label: null,
                icon: null,
                component: null,
                payload: null,
                openKey: 0,
                size: 'module',
                width: '',
                dialogWidth: 'min(1100px, 92vw)',
                maximizable: false,
            };
        },
        /**
         * Handler opsional sebelum tab ditutup (mis. cek form kotor / filter).
         * Hanya tab yang sedang dimount yang biasanya mendaftar guard.
         */
        registerTabCloseGuard(id, fn) {
            if (!id || typeof fn !== 'function') return;
            this.tabCloseGuards = { ...this.tabCloseGuards, [id]: fn };
        },
        unregisterTabCloseGuard(id) {
            if (!id || !this.tabCloseGuards[id]) return;
            const next = { ...this.tabCloseGuards };
            delete next[id];
            this.tabCloseGuards = next;
        },
        /** Tandai apakah tab punya teks di kolom pencarian global (bisa dibaca saat tab tidak aktif). */
        setTabPendingGlobalSearch(id, pending) {
            if (!id) return;
            const next = { ...this.tabPendingGlobalSearch };
            if (pending) {
                next[id] = true;
            } else {
                delete next[id];
            }
            this.tabPendingGlobalSearch = next;
        },
        clearTabPendingGlobalSearch(id) {
            this.setTabPendingGlobalSearch(id, false);
        },
        closeTab(id) {
            const index = this.tabs.findIndex((t) => t.id === id);

            if (index === -1) {
                return;
            }

            const tab = this.tabs[index];
            /** Tab first-load / tab-no-close tidak boleh ditutup. */
            if (tab?.closable === false) {
                return;
            }

            this.tabs.splice(index, 1);
            this.unregisterTabCloseGuard(id);
            this.clearTabPendingGlobalSearch(id);
            cleanupFilterPanelTab(id);

            if (this.activeTab === id) {
                const closedIdx = index;
                const next =
                    this.tabs[closedIdx] ??
                    this.tabs[closedIdx - 1] ??
                    this.tabs.at(-1);
                this.activeTab = next?.id ?? null;
            }
        },
        closeOthers(id) {
            const tab = this.tabs.find((t) => t.id === id);
            if (!tab) return;
            /** Pertahankan tab aktif dan tab yang dikunci. */
            const kept = this.tabs.filter((t) => t.id === id || t.closable === false);
            for (const t of this.tabs) {
                if (!kept.some((k) => k.id === t.id)) {
                    this.unregisterTabCloseGuard(t.id);
                    this.clearTabPendingGlobalSearch(t.id);
                    cleanupFilterPanelTab(t.id);
                }
            }
            this.tabs = kept;
            this.activeTab = id;
        },
        closeToRight(id) {
            const index = this.tabs.findIndex((t) => t.id === id);
            if (index === -1) return;
            const keptLeft = this.tabs.slice(0, index + 1);
            const right = this.tabs.slice(index + 1);
            /** Tab dikunci di kanan tetap ada. */
            const pinnedRight = right.filter((t) => t.closable === false);
            const removed = right.filter((t) => t.closable !== false);
            for (const t of removed) {
                this.unregisterTabCloseGuard(t.id);
                this.clearTabPendingGlobalSearch(t.id);
                cleanupFilterPanelTab(t.id);
            }
            this.tabs = [...keptLeft, ...pinnedRight];
            if (this.activeTab && !this.tabs.some((t) => t.id === this.activeTab)) {
                this.activeTab = id;
            }
        },
        closeAll() {
            /** Tab first-load / tab-no-close tetap dibuka. */
            const pinned = this.tabs.filter((t) => t.closable === false);
            const removed = this.tabs.filter((t) => t.closable !== false);
            for (const t of removed) {
                this.unregisterTabCloseGuard(t.id);
                this.clearTabPendingGlobalSearch(t.id);
                cleanupFilterPanelTab(t.id);
            }
            if (pinned.length === 0) {
                this.tabCloseGuards = {};
                this.tabPendingGlobalSearch = {};
                useFilterPanelStore().cleanupAll();
            }
            this.tabs = pinned;
            this.activeTab = pinned[0]?.id ?? null;
        },
    },
    persist: false, // Tidak di-persist: saat refresh, tab modul dikosongkan (seperti setelah login baru)
});

