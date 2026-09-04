import { computed, onMounted, onUnmounted, unref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import { useModulesStore } from '@/stores/modules';
import { useFilterPanelStore } from '@/stores/filterPanel';

/**
 * API panel filter data per tab modul — daftar ke store, sinkron filters/context.
 * @param {object} options
 * @param {string} [options.title]
 * @param {import('vue').Component} options.component
 * @param {object} [options.initialFilters]
 * @param {object|import('vue').Ref|import('vue').ComputedRef} [options.context]
 * @param {'docked'|'floating'} [options.defaultMode]
 * @param {() => void} [options.onApply]
 * @param {() => void} [options.onReset]
 */
export function useFwFilterPanel(options = {}) {
    const modulesStore = useModulesStore();
    const filterPanelStore = useFilterPanelStore();
    const { byTab } = storeToRefs(filterPanelStore);

    /** Tab modul yang sedang aktif — kunci isolasi state panel. */
    const tabId = computed(() => modulesStore.activeTab);

    /** Entri panel filter tab aktif (null jika belum terdaftar). */
    const entry = computed(() => {
        const id = tabId.value;
        if (!id) {
            return null;
        }
        return byTab.value[id] ?? null;
    });

    /** State filter sinkron dengan store tab aktif. */
    const filters = computed({
        get() {
            return entry.value?.filters ?? {};
        },
        set(val) {
            const id = tabId.value;
            if (id) {
                filterPanelStore.setFilters(id, val);
            }
        },
    });

    /** Panel sedang terbuka. */
    const visible = computed(() => Boolean(entry.value?.visible));

    /** Mode tampilan: docked atau floating. */
    const mode = computed(() => entry.value?.mode ?? options.defaultMode ?? 'floating');

    /** Daftarkan panel ke store saat modul mount. */
    function registerPanel() {
        const id = tabId.value;
        if (!id || !options.component) {
            return;
        }
        filterPanelStore.register(id, {
            title: options.title,
            component: options.component,
            initialFilters: options.initialFilters,
            context: unref(options.context) ?? {},
            defaultMode: options.defaultMode ?? 'floating',
            onApply: options.onApply,
            onReset: options.onReset,
        });
    }

    /** Tampilkan panel filter. */
    function open(panelMode) {
        const id = tabId.value;
        if (id) {
            filterPanelStore.open(id, panelMode);
        }
    }

    /** Sembunyikan panel filter. */
    function close() {
        const id = tabId.value;
        if (id) {
            filterPanelStore.close(id);
        }
    }

    /** Toggle panel; mode opsional saat membuka. */
    function toggle(panelMode) {
        const id = tabId.value;
        if (id) {
            filterPanelStore.toggle(id, panelMode);
        }
    }

    /** Ganti mode docked / floating. */
    function setMode(nextMode) {
        const id = tabId.value;
        if (id) {
            filterPanelStore.setMode(id, nextMode);
        }
    }

    /** Perbarui konteks read-only komponen filter. */
    function setContext(ctx) {
        const id = tabId.value;
        if (id) {
            filterPanelStore.updateContext(id, ctx);
        }
    }

    onMounted(() => {
        registerPanel();
    });

    onUnmounted(() => {
        const id = tabId.value;
        if (id) {
            filterPanelStore.unregisterComponent(id);
        }
    });

    /** Sinkronkan context reaktif ke store bila opsi berupa ref/computed. */
    if (options.context && typeof options.context === 'object' && 'value' in options.context) {
        watch(
            () => unref(options.context),
            (ctx) => {
                setContext(ctx);
            },
            { deep: true },
        );
    }

    /** Re-register callback saat tabId berubah (edge case). */
    watch(tabId, (id, prev) => {
        if (prev && prev !== id) {
            filterPanelStore.unregisterComponent(prev);
        }
        if (id) {
            registerPanel();
        }
    });

    return {
        filters,
        visible,
        mode,
        open,
        close,
        toggle,
        setMode,
        setContext,
    };
}
