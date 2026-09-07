<script setup>
import { computed, provide, ref, useAttrs, useSlots, watch } from 'vue';
import { isEmbeddedTableContext, useAppTableFillHeight } from '@/composables/useAppTableFillHeight';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import AppTableColumnSlot from '@/components/ui/AppTableColumnSlot.vue';

defineOptions({ inheritAttrs: false });

const emit = defineEmits(['row-click']);

const props = defineProps({
    /** Baris tabel (utama). */
    items: {
        type: Array,
        default: () => [],
    },
    /** Alias legacy — gunakan `items` di modul baru. */
    value: {
        type: Array,
        default: undefined,
    },
    loading: {
        type: Boolean,
        default: false,
    },
    dataKey: {
        type: [String, Function],
        default: null,
    },
    /** Kelas baris (fungsi atau string) — diteruskan ke PrimeVue DataTable. */
    rowClass: {
        type: [Function, String],
        default: null,
    },
    /** Mode deklaratif: kolom dari prop `columns` + slot bernama per `key`. */
    columns: {
        type: Array,
        default: () => [],
    },
    rowNumbers: {
        type: Boolean,
        default: false,
    },
    rowNumberOffset: {
        type: Number,
        default: 0,
    },
    scrollable: {
        type: Boolean,
        default: true,
    },
    scrollHeight: {
        type: String,
        default: 'flex',
    },
    /**
     * Isi tinggi sisa viewport agar scroll terjadi di tbody PrimeVue (bukan container modul).
     * Default: aktif untuk halaman list (scrollable + flex), mati otomatis untuk widget embedded.
     */
    fillViewport: {
        type: Boolean,
        default: undefined,
    },
    /** Tinggi minimum (px) saat fillViewport aktif. */
    fillMinHeight: {
        type: Number,
        default: 200,
    },
    /** Jarak bawah (px) tambahan setelah padding Card terukur otomatis. */
    fillBottomGap: {
        type: Number,
        default: 0,
    },
    stripedRows: {
        type: Boolean,
        default: true,
    },
    /**
     * Menimpa konfigurasi global garis tabel (jarang).
     * Jangan pakai atribut `show-gridlines` di AppTable — diabaikan agar global berlaku.
     */
    gridlines: {
        type: Boolean,
        default: undefined,
    },
    /** PrimeVue: klik ketiga menghapus sort (lihat primevue.org/datatable#sort). */
    removableSort: {
        type: Boolean,
        default: true,
    },
    tableClass: {
        type: String,
        default: 'p-datatable-sm',
    },
});

const attrs = useAttrs();
const slots = useSlots();
const wrapperRef = ref(null);
const { tableStyle } = useFwTableStyle();

/** Konteks widget (dashboard grid, caption di bawah) — fill viewport dimatikan otomatis. */
const embeddedContext = ref(false);

/** Perbarui deteksi embedded setelah mount / perubahan DOM di parent. */
function refreshEmbeddedContext() {
    embeddedContext.value = isEmbeddedTableContext(wrapperRef.value);
}

/** Auto-fill tinggi: halaman list saja; widget/dashboard/dialog pakai prop eksplisit bila perlu. */
const shouldFillViewport = computed(() => {
    if (props.fillViewport !== undefined) {
        return props.fillViewport;
    }
    if (!props.scrollable || props.scrollHeight !== 'flex') {
        return false;
    }
    return !embeddedContext.value;
});

const { fillHeightPx } = useAppTableFillHeight(wrapperRef, () => ({
    enabled: shouldFillViewport.value,
    minHeight: props.fillMinHeight,
    bottomGap: props.fillBottomGap,
}));

watch(wrapperRef, () => refreshEmbeddedContext(), { immediate: true });

provide('fwTableSortEnabled', computed(() => tableStyle.value.sortEnabled));

const tableValue = computed(() => {
    if (Array.isArray(props.items) && props.items.length > 0) {
        return props.items;
    }
    if (Array.isArray(props.value)) {
        return props.value;
    }
    return props.items ?? props.value ?? [];
});

const useDeclarativeColumns = computed(() => Array.isArray(props.columns) && props.columns.length > 0);

const effectiveColumns = computed(() => {
    if (!props.rowNumbers) {
        return props.columns;
    }
    return [
        {
            key: '__row',
            label: 'No.',
            width: '3rem',
        },
        ...props.columns,
    ];
});

/** Grid penuh vs horizontal — `gridlines` prop menimpa konfigurasi tampilan. */
const effectiveShowGridlines = computed(() => {
    if (props.gridlines !== undefined) {
        return props.gridlines;
    }
    return tableStyle.value.verticalBorder;
});

const wrapperClass = computed(() => [
    'app-table-wrapper',
    shouldFillViewport.value ? 'app-table--fill-viewport' : '',
    props.scrollable ? 'app-table--scrollable' : '',
    !effectiveShowGridlines.value ? 'app-table--no-vertical' : '',
    !tableStyle.value.sortEnabled ? 'app-table--sort-disabled' : '',
    tableStyle.value.fontSize ? 'app-table--custom-font' : '',
    attrs.class,
]);

const wrapperStyle = computed(() => {
    const style = {
        '--fw-table-header-bg': tableStyle.value.headerBg,
        '--fw-table-row-height': tableStyle.value.rowHeight,
    };
    if (tableStyle.value.fontSize) {
        style['--fw-table-font-size'] = tableStyle.value.fontSize;
    }
    if (shouldFillViewport.value && fillHeightPx.value != null) {
        style['--app-table-fill-height'] = `${fillHeightPx.value}px`;
    }
    return style;
});

/** Props DataTable (tanpa show-gridlines / onRowClick — listener di-forward eksplisit). */
const dataTableBind = computed(() => {
    const { class: _c, style: _s, showGridlines: _sg, onRowClick: _orc, ...rest } = attrs;
    return rest;
});

/** Teruskan row-click PrimeVue agar `$event.data` selalu ada di modul. */
function onRowClick(event) {
    emit('row-click', event);
}
</script>

<template>
    <div ref="wrapperRef" :class="wrapperClass" :style="[wrapperStyle, attrs.style]">
        <div v-if="$slots.toolbar" class="app-table-toolbar mb-3">
            <slot name="toolbar" />
        </div>

        <DataTable
            v-bind="dataTableBind"
            :value="tableValue"
            :data-key="typeof dataKey === 'string' ? dataKey : undefined"
            :loading="loading"
            :row-class="rowClass"
            :scrollable="scrollable"
            :scroll-height="scrollHeight"
            :striped-rows="stripedRows"
            :show-gridlines="effectiveShowGridlines"
            :removable-sort="removableSort"
            :class="tableClass"
            @row-click="onRowClick"
        >
            <template v-if="useDeclarativeColumns">
                <Column
                    v-if="rowNumbers"
                    header="No."
                    style="width: 3rem"
                    body-class="text-right text-color-secondary"
                >
                    <template #body="{ index }">
                        {{ index + 1 + rowNumberOffset }}
                    </template>
                </Column>
                <Column
                    v-for="col in effectiveColumns.filter((c) => c.key !== '__row')"
                    :key="col.key"
                    :field="col.key"
                    :header="col.label"
                    :sortable="tableStyle.sortEnabled && !!col.sortable"
                    :style="col.width ? { width: col.width } : undefined"
                    :body-class="col.bodyClass"
                >
                    <template v-if="slots[col.key]" #body="slotProps">
                        <slot
                            :name="col.key"
                            :row="slotProps.data"
                            :value="slotProps.data[col.key]"
                            :index="slotProps.index"
                        />
                    </template>
                </Column>
            </template>
            <AppTableColumnSlot v-else :forward-slots="slots" />

            <template #empty>
                <slot name="empty">
                    <div class="p-3 text-center text-color-secondary">Tidak ada data.</div>
                </slot>
            </template>
            <template v-if="$slots.footer" #footer>
                <slot name="footer" />
            </template>
        </DataTable>

        <div v-if="$slots.footerbar" class="app-table-footerbar mt-3">
            <slot name="footerbar" />
        </div>
    </div>
</template>

<style scoped>
.app-table-wrapper {
    display: flex;
    flex-direction: column;
    min-height: 0;
    min-width: 0;
    width: 100%;
}

.app-table-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    width: 100%;
}

.app-table-wrapper.app-table--custom-font :deep(.p-datatable) {
    font-size: var(--fw-table-font-size);
}

.app-table-wrapper :deep(.p-datatable .p-datatable-tbody > tr > td),
.app-table-wrapper :deep(.p-datatable .p-datatable-thead > tr > th) {
    min-height: var(--fw-table-row-height, 2.5rem);
    padding-block: max(0.35rem, calc((var(--fw-table-row-height, 2.5rem) - 1.25em) / 2));
}
</style>
