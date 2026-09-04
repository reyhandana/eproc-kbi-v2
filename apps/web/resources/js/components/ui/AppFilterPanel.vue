<script setup>
import { computed } from 'vue';
import Button from 'primevue/button';
import Drawer from 'primevue/drawer';
import AppFilterActions from '@/components/ui/AppFilterActions.vue';
import { useModulesStore } from '@/stores/modules';
import { useFilterPanelStore } from '@/stores/filterPanel';

const props = defineProps({
    /** `docked` menempel kanan modul; `floating` Drawer overlay. */
    variant: {
        type: String,
        default: 'docked',
        validator: (v) => v === 'docked' || v === 'floating',
    },
});

const modulesStore = useModulesStore();
const filterPanelStore = useFilterPanelStore();

/** Entri panel tab aktif yang cocok dengan variant render ini. */
const entry = computed(() => {
    const tabId = modulesStore.activeTab;
    if (!tabId) {
        return null;
    }
    const row = filterPanelStore.byTab[tabId];
    if (!row?.visible || !row.component || row.mode !== props.variant) {
        return null;
    }
    return row;
});

/** Lebar panel dari entry atau token CSS global. */
const panelWidth = computed(() => {
    const w = Number(entry.value?.width);
    if (Number.isFinite(w) && w > 0) {
        return `${w}px`;
    }
    return 'var(--fw-filter-panel-width, 300px)';
});

/** Binding visible Drawer floating ↔ store. */
const drawerVisible = computed({
    get() {
        return Boolean(entry.value?.visible);
    },
    set(val) {
        const tabId = modulesStore.activeTab;
        if (!tabId) {
            return;
        }
        if (val) {
            filterPanelStore.open(tabId);
        } else {
            filterPanelStore.close(tabId);
        }
    },
});

/** Tutup panel aktif. */
function onClose() {
    const tabId = modulesStore.activeTab;
    if (tabId) {
        filterPanelStore.close(tabId);
    }
}

/** Toggle docked ↔ floating. */
function onToggleMode() {
    const tabId = modulesStore.activeTab;
    if (!tabId || !entry.value) {
        return;
    }
    const next = entry.value.mode === 'docked' ? 'floating' : 'docked';
    filterPanelStore.setMode(tabId, next);
}

/** Terapkan filter — delegasi ke callback modul. */
function onApply() {
    const tabId = modulesStore.activeTab;
    if (tabId) {
        filterPanelStore.invokeApply(tabId);
    }
}

/** Reset filter — reset field + callback modul. */
function onReset() {
    const tabId = modulesStore.activeTab;
    if (tabId) {
        filterPanelStore.invokeReset(tabId);
    }
}

/** Sinkronkan perubahan field dari komponen filter modul. */
function onFiltersUpdate(val) {
    const tabId = modulesStore.activeTab;
    if (tabId) {
        filterPanelStore.setFilters(tabId, val);
    }
}
</script>

<template>
    <aside
        v-if="variant === 'docked' && entry"
        class="fw-filter-panel fw-filter-panel--docked flex flex-column min-h-0 shrink-0"
        :style="{ width: panelWidth }"
        aria-label="Panel filter data"
    >
        <header class="fw-filter-panel-header flex align-items-center justify-content-between gap-2 shrink-0">
            <span class="fw-filter-panel-title font-semibold">{{ entry.title }}</span>
            <div class="flex align-items-center gap-1">
                <Button
                    icon="pi pi-window-maximize"
                    text
                    rounded
                    size="small"
                    severity="secondary"
                    aria-label="Mode floating"
                    @click="onToggleMode"
                />
                <Button
                    icon="pi pi-times"
                    text
                    rounded
                    size="small"
                    severity="secondary"
                    aria-label="Tutup panel filter"
                    @click="onClose"
                />
            </div>
        </header>
        <div class="fw-filter-panel-content flex-1 min-h-0 overflow-y-auto">
            <div class="fw-filter-panel-fields">
                <component
                    :is="entry.component"
                    :model-value="entry.filters"
                    :context="entry.context"
                    @update:model-value="onFiltersUpdate"
                    @apply="onApply"
                    @reset="onReset"
                    @close="onClose"
                />
            </div>
            <footer class="fw-filter-panel-footer">
                <AppFilterActions @apply="onApply" @reset="onReset" />
            </footer>
        </div>
    </aside>

    <Drawer
        v-else-if="variant === 'floating'"
        v-model:visible="drawerVisible"
        position="right"
        :style="{ width: panelWidth }"
        :modal="true"
        :dismissable="true"
        class="fw-filter-panel-drawer"
        @hide="onClose"
    >
        <template #header>
            <div class="fw-filter-panel-header-inner flex align-items-center justify-content-between gap-2 w-full min-w-0 pr-2">
                <span class="fw-filter-panel-title font-semibold truncate">{{ entry?.title ?? 'Filter Data' }}</span>
            </div>
        </template>
        <div v-if="entry" class="fw-filter-panel-content">
            <div class="fw-filter-panel-fields">
                <component
                    :is="entry.component"
                    :model-value="entry.filters"
                    :context="entry.context"
                    @update:model-value="onFiltersUpdate"
                    @apply="onApply"
                    @reset="onReset"
                    @close="onClose"
                />
            </div>
            <footer class="fw-filter-panel-footer">
                <AppFilterActions @apply="onApply" @reset="onReset" />
            </footer>
        </div>
    </Drawer>
</template>

<style scoped>
.fw-filter-panel--docked {
    align-self: stretch;
    height: 100%;
    background: var(--fw-bg2, var(--fw-bg));
    border-left: 1px solid var(--fw-border);
    font-size: var(--fw-font-size-md);
}

.fw-filter-panel-header {
    padding: 0.625rem 0.75rem;
    border-bottom: 1px solid var(--fw-border);
    background: var(--fw-bg);
}

.fw-filter-panel-title {
    font-size: var(--fw-font-size-md);
    color: var(--fw-text);
}

.fw-filter-panel-content {
    background: var(--fw-bg2, var(--fw-bg));
}

.fw-filter-panel-fields {
    padding: 0.75rem;
}

.fw-filter-panel-footer {
    padding: 0.75rem;
    border-top: 1px solid var(--fw-border);
    background: var(--fw-bg);
}
</style>

<!-- Drawer teleport ke body — selaraskan zona header/body dengan panel docked. -->
<style>
.fw-filter-panel-drawer.p-drawer {
    font-size: var(--fw-font-size-md);
    background: var(--fw-bg2, var(--fw-bg));
}

.fw-filter-panel-drawer .p-drawer-header {
    padding: 0.625rem 0.75rem;
    border-bottom: 1px solid var(--fw-border);
    background: var(--fw-bg);
}

.fw-filter-panel-drawer .p-drawer-content {
    padding: 0;
    background: var(--fw-bg2, var(--fw-bg));
}

.fw-filter-panel-drawer .fw-filter-panel-fields {
    padding: 0.75rem;
}

.fw-filter-panel-drawer .fw-filter-panel-footer {
    padding: 0.75rem;
    border-top: 1px solid var(--fw-border);
    background: var(--fw-bg);
}

.fw-filter-panel-drawer .fw-filter-panel-title {
    font-size: var(--fw-font-size-md);
    color: var(--fw-text);
}
</style>
