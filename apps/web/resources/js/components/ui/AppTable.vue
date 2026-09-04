<script setup>
import { computed, provide, useAttrs, useSlots } from 'vue';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import AppTableColumnSlot from '@/components/ui/AppTableColumnSlot.vue';

defineOptions({ inheritAttrs: false });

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
     * Menimpa zebra global. `undefined` = ikuti Konfigurasi Tampilan.
     */
    stripedRows: {
        type: Boolean,
        default: undefined,
    },
    /**
     * Menimpa hover baris global. `undefined` = ikuti Konfigurasi Tampilan.
     */
    rowHover: {
        type: Boolean,
        default: undefined,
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
const { tableStyle } = useFwTableStyle();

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

/** Zebra — prop menimpa konfigurasi tampilan. */
const effectiveStripedRows = computed(() => {
    if (props.stripedRows !== undefined) {
        return props.stripedRows;
    }
    return tableStyle.value.striped !== false;
});

/** Hover baris — prop menimpa konfigurasi tampilan. */
const effectiveRowHover = computed(() => {
    if (props.rowHover !== undefined) {
        return props.rowHover;
    }
    return tableStyle.value.rowHover !== false;
});

const wrapperClass = computed(() => [
    'app-table-wrapper',
    !effectiveShowGridlines.value ? 'app-table--no-vertical' : '',
    !tableStyle.value.sortEnabled ? 'app-table--sort-disabled' : '',
    !effectiveRowHover.value ? 'app-table--no-row-hover' : '',
    tableStyle.value.fontSize ? 'app-table--custom-font' : '',
    attrs.class,
]);

const wrapperStyle = computed(() => {
    const style = {
        '--fw-table-header-bg': tableStyle.value.headerBg,
        '--fw-table-row-height': tableStyle.value.rowHeight,
    };
    if (tableStyle.value.headerBgDark) {
        style['--fw-table-header-bg-dark'] = tableStyle.value.headerBgDark;
    }
    if (tableStyle.value.fontSize) {
        style['--fw-table-font-size'] = tableStyle.value.fontSize;
    }
    return style;
});

/** Props DataTable (tanpa show-gridlines dari modul — ikuti konfigurasi global). */
const dataTableBind = computed(() => {
    const { class: _c, style: _s, showGridlines: _sg, ...rest } = attrs;
    return rest;
});
</script>

<template>
    <div :class="wrapperClass" :style="[wrapperStyle, attrs.style]">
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
            :striped-rows="effectiveStripedRows"
            :row-hover="effectiveRowHover"
            :show-gridlines="effectiveShowGridlines"
            :removable-sort="removableSort"
            :class="tableClass"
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
