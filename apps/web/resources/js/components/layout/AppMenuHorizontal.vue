<script setup>
import { ref, computed } from 'vue';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import { useMenuTree } from '@/composables/useMenuTree';

const auth = useAuthStore();
const modulesStore = useModulesStore();

const activeModuleId = computed(() => {
    if (!modulesStore.activeTab) return null;
    const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
    return tab?.module_id ?? null;
});

const { menuSections: rawMenuSections } = useMenuTree(
    (mod, asModal) => modulesStore.openModule(mod, asModal),
    activeModuleId,
);

const searchKeyword = ref('');

function filterMenuItems(items, keyword) {
    if (!keyword || !keyword.trim()) return items;
    const q = keyword.trim().toLowerCase();
    return items
        .map((item) => {
            if (item.items) {
                const filtered = filterMenuItems(item.items, keyword);
                const labelMatch = (item.label || '').toLowerCase().includes(q);
                if (filtered.length > 0 || labelMatch) {
                    return { ...item, items: filtered.length ? filtered : item.items };
                }
                return null;
            }
            return (item.label || '').toLowerCase().includes(q) ? item : null;
        })
        .filter(Boolean);
}

function filterMenuSections(sections, keyword) {
    if (!keyword || !keyword.trim()) return sections;
    return sections
        .map((sec) => {
            const filtered = filterMenuItems(sec.items, keyword);
            if (filtered.length > 0) {
                return { header: sec.header, items: filtered };
            }
            const headerMatch = (sec.header || '').toLowerCase().includes(keyword.trim().toLowerCase());
            return headerMatch ? sec : null;
        })
        .filter(Boolean);
}

const menuSections = computed(() => filterMenuSections(rawMenuSections.value, searchKeyword.value));

const menubarModel = computed(() =>
    (menuSections.value || []).map((sec, idx) => ({
        key: `sec_${idx}_${sec.header}`,
        label: sec.header,
        icon: 'pi pi-fw pi-th-large',
        items: sec.items,
    })),
);
</script>

<template>
    <div class="fw-menubar-wrap">
        <div class="fw-menubar-search">
            <IconField>
                <InputIcon class="pi pi-search" />
                <InputText
                    v-model="searchKeyword"
                    placeholder="Cari menu..."
                    size="small"
                    class="w-full"
                />
            </IconField>
        </div>
        <div class="fw-menubar-scroll">
            <Menubar :model="menubarModel" class="fw-menubar" />
        </div>
    </div>
</template>

<style scoped>
.fw-menubar-wrap {
    grid-column: 1 / -1;
    border-bottom: 1px solid var(--fw-border);
    background: var(--fw-bg2);
    padding: 0 1rem;
    min-height: 44px;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 0.75rem;
    position: relative;
    z-index: 50;
    box-sizing: border-box;
}

.fw-menubar-search {
    flex-shrink: 0;
    width: 200px;
}

.fw-menubar-search :deep(.p-iconfield) {
    width: 100%;
}

.fw-menubar-scroll {
    flex: 1;
    min-width: 0;
    overflow-x: auto;
    overflow-y: visible;
    -webkit-overflow-scrolling: touch;
}

.fw-menubar {
    width: max-content;
    min-width: 100%;
    border: none;
    background: transparent;
}

.fw-menubar :deep(.p-menubar-root-list) {
    gap: 4px;
    flex-wrap: nowrap;
}

.fw-menubar :deep(.p-menubar-item-link) {
    border-radius: 10px;
    padding: 0.5rem 0.75rem;
    font-size: var(--fw-font-size-md);
    color: var(--fw-text);
}

.fw-menubar :deep(.p-menubar-item-link:hover) {
    background: var(--fw-sidebar-hover);
}

.fw-menubar :deep(.p-menubar-submenu) {
    z-index: 9999;
}
</style>

