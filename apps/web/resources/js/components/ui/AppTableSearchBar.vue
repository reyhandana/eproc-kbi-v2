<script setup>
/**
 * Toolbar standar modul tabel: kiri = leading + search, kanan = beforeSearch → Cari → afterSearch → Filter → aksi modul.
 */
import Button from 'primevue/button';

defineOptions({
    name: 'AppTableSearchBar',
});

const props = defineProps({
    /** Spinner tombol Cari. */
    loading: { type: Boolean, default: false },
    /** Nonaktifkan tombol Cari. */
    searchDisabled: { type: Boolean, default: false },
    /** Nonaktifkan tombol Filter. */
    filterDisabled: { type: Boolean, default: false },
    /** Ada filter panel aktif — highlight tombol Filter. */
    hasActiveFilters: { type: Boolean, default: false },
    /** Panel filter sedang terbuka. */
    filterPanelVisible: { type: Boolean, default: false },
    /** Tampilkan tombol Cari (default ya). */
    showSearch: { type: Boolean, default: true },
    /** Tampilkan tombol Filter (default ya). */
    showFilter: { type: Boolean, default: true },
    /** Label tombol Cari. */
    searchLabel: { type: String, default: 'Cari' },
    /** Label tombol Filter. */
    filterLabel: { type: String, default: 'Filter' },
});

defineEmits(['search', 'filter']);
</script>

<template>
    <div class="app-table-search-bar flex flex-wrap gap-2 align-items-center justify-content-between w-full min-w-0">
        <div class="app-table-search-bar__start flex flex-wrap gap-2 align-items-center flex-1 min-w-0">
            <slot name="leading" />
            <slot name="search" />
        </div>
        <div class="app-table-search-bar__actions flex gap-2 shrink-0 flex-wrap align-items-center">
            <slot name="beforeSearch" />
            <Button
                v-if="showSearch"
                :label="searchLabel"
                icon="pi pi-search"
                size="small"
                :loading="loading"
                :disabled="searchDisabled"
                @click="$emit('search')"
            />
            <slot name="afterSearch" />
            <Button
                v-if="showFilter"
                :label="filterLabel"
                icon="pi pi-filter"
                size="small"
                :severity="hasActiveFilters ? 'primary' : 'secondary'"
                :outlined="!filterPanelVisible && !hasActiveFilters"
                :disabled="filterDisabled"
                aria-label="Buka panel filter data"
                @click="$emit('filter')"
            />
            <slot name="actions" />
        </div>
    </div>
</template>
