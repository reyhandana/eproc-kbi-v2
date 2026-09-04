import { defineStore } from 'pinia';

/** Salin objek filter agar reaktivitas Pinia terpicu (array field disalin dangkal). */
function cloneFilters(obj) {
    if (obj === null || obj === undefined) {
        return {};
    }
    if (typeof obj !== 'object' || Array.isArray(obj)) {
        return {};
    }
    const out = { ...obj };
    for (const key of Object.keys(out)) {
        if (Array.isArray(out[key])) {
            out[key] = [...out[key]];
        }
    }
    return out;
}

/** Entri panel filter per tab modul. */
function buildEntry(existing, config) {
    /** Snapshot default untuk Reset dari footer panel. */
    const initialFilters = config.initialFilters !== undefined
        ? cloneFilters(config.initialFilters)
        : (existing?.initialFilters ?? {});
    return {
        visible: existing?.visible ?? false,
        mode: existing?.mode ?? config.defaultMode ?? 'floating',
        title: config.title ?? existing?.title ?? 'Filter Data',
        width: existing?.width ?? 300,
        initialFilters,
        filters: existing?.filters ?? cloneFilters(initialFilters),
        context: config.context ?? existing?.context ?? {},
        component: config.component ?? existing?.component ?? null,
        onApply: config.onApply ?? existing?.onApply ?? null,
        onReset: config.onReset ?? existing?.onReset ?? null,
    };
}

export const useFilterPanelStore = defineStore('filterPanel', {
    state: () => ({
        /** `tabId` → konfigurasi panel filter modul tersebut. */
        byTab: {},
    }),
    actions: {
        /** Daftarkan / perbarui panel filter untuk tab aktif modul pemanggil. */
        register(tabId, config = {}) {
            if (!tabId) {
                return;
            }
            const existing = this.byTab[tabId];
            this.byTab = {
                ...this.byTab,
                [tabId]: buildEntry(existing, config),
            };
        },

        /** Lepas referensi komponen/callback saat modul unmount (state filter tetap). */
        unregisterComponent(tabId) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            const entry = this.byTab[tabId];
            this.byTab = {
                ...this.byTab,
                [tabId]: {
                    ...entry,
                    component: null,
                    onApply: null,
                    onReset: null,
                },
            };
        },

        /** Tampilkan panel; mode opsional menimpa mode saat ini. */
        open(tabId, mode) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            const entry = this.byTab[tabId];
            this.byTab = {
                ...this.byTab,
                [tabId]: {
                    ...entry,
                    visible: true,
                    mode: mode ?? entry.mode,
                },
            };
        },

        /** Sembunyikan panel tanpa menghapus state filter. */
        close(tabId) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            this.byTab = {
                ...this.byTab,
                [tabId]: { ...this.byTab[tabId], visible: false },
            };
        },

        /** Toggle visibility; saat buka pertama kali pakai mode argumen atau default entry. */
        toggle(tabId, mode) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            const entry = this.byTab[tabId];
            if (entry.visible) {
                this.close(tabId);
            } else {
                this.open(tabId, mode ?? entry.mode);
            }
        },

        /** Ganti mode docked ↔ floating. */
        setMode(tabId, mode) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            if (mode !== 'docked' && mode !== 'floating') {
                return;
            }
            this.byTab = {
                ...this.byTab,
                [tabId]: { ...this.byTab[tabId], mode },
            };
        },

        /** Ganti seluruh objek filter tab. */
        setFilters(tabId, filters) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            this.byTab = {
                ...this.byTab,
                [tabId]: { ...this.byTab[tabId], filters: cloneFilters(filters) },
            };
        },

        /** Perbarui konteks read-only untuk komponen filter. */
        updateContext(tabId, context) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            this.byTab = {
                ...this.byTab,
                [tabId]: { ...this.byTab[tabId], context: context ?? {} },
            };
        },

        /** Panggil callback `onApply` modul pemanggil. */
        invokeApply(tabId) {
            const fn = this.byTab[tabId]?.onApply;
            if (typeof fn === 'function') {
                fn();
            }
        },

        /** Reset field ke `initialFilters`, lalu panggil callback `onReset` modul. */
        invokeReset(tabId) {
            const entry = this.byTab[tabId];
            if (!entry) {
                return;
            }
            this.byTab = {
                ...this.byTab,
                [tabId]: {
                    ...entry,
                    filters: cloneFilters(entry.initialFilters),
                },
            };
            const fn = this.byTab[tabId]?.onReset;
            if (typeof fn === 'function') {
                fn();
            }
        },

        /** Hapus entry tab (saat tab ditutup). */
        cleanup(tabId) {
            if (!tabId || !this.byTab[tabId]) {
                return;
            }
            const next = { ...this.byTab };
            delete next[tabId];
            this.byTab = next;
        },

        /** Kosongkan semua panel (saat tutup semua tab). */
        cleanupAll() {
            this.byTab = {};
        },
    },
});
