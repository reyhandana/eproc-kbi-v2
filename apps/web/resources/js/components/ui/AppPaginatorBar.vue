<script setup>
/**
 * Paginator PrimeVue dengan slot #container (baris per halaman + ringkasan + nomor halaman).
 * Reusable untuk DataTable lazy / daftar server-side.
 */
import { computed, ref, useId, watch } from "vue";
import Button from "primevue/button";
import Paginator from "primevue/paginator";
import Select from "primevue/select";
import InputNumber from "primevue/inputnumber";
import { useFwTableStyle } from "@/composables/useFwTableStyle";

defineOptions({
    name: "AppPaginatorBar",
});

const props = defineProps({
    /** Offset 0-based baris pertama (sinkron dengan DataTable / server) */
    first: {
        type: Number,
        required: true,
    },
    /** Jumlah baris per halaman */
    rows: {
        type: Number,
        required: true,
    },
    totalRecords: {
        type: Number,
        required: true,
    },
    /** Pilihan jumlah baris, mis. [10, 20, 50, 100] */
    rowsPerPageOptions: {
        type: Array,
        default: () => [10, 25, 50, 100, 250, 500, 1000],
    },
    /**
     * Kata setelah jumlah total, mis. "order", "pelanggan", "baris".
     * Contoh: "Menampilkan 1 – 10 dari 100 order"
     */
    recordLabel: {
        type: String,
        default: "data",
    },
    /** id unik untuk &lt;label for&gt; dropdown baris (a11y). Default: generate */
    rowsDropdownInputId: {
        type: String,
        default: null,
    },
    navAriaLabel: {
        type: String,
        default: "Navigasi halaman",
    },
    /**
     * Class tambahan pada root Paginator (boleh beberapa, dipisah spasi).
     * Tipografi default memakai class internal `app-paginator-bar` — tidak perlu mengulang di sini.
     */
    paginatorClass: {
        type: String,
        default: "fw-paginator-bar",
    },
    /** Tampilkan isi jumlah baris manual + tombol Terapkan (reset ke halaman pertama) */
    allowCustomRows: {
        type: Boolean,
        default: false,
    },
    customRowsMin: {
        type: Number,
        default: 1,
    },
    customRowsMax: {
        type: Number,
        default: 2000,
    },
    /** Menimpa variasi dari konfigurasi tampilan: full | compact | minimal */
    variant: {
        type: String,
        default: undefined,
    },
});

const emit = defineEmits(["page"]);

const { tableStyle } = useFwTableStyle();

const effectiveVariant = computed(() => {
    const v = props.variant ?? tableStyle.value.paginatorVariant ?? "full";
    return v === "compact" || v === "minimal" ? v : "full";
});

const autoId = useId();
const rowsDropdownId = computed(
    () => props.rowsDropdownInputId ?? `fw-paginator-rows-${autoId}`,
);

const rowsPerPageDropdownOptions = computed(() =>
    props.rowsPerPageOptions.map((n) => ({ label: String(n), value: n })),
);

const customRowsDraft = ref(
    typeof props.rows === "number" && Number.isFinite(props.rows)
        ? props.rows
        : 25,
);

watch(
    () => props.rows,
    (v) => {
        if (typeof v === "number" && Number.isFinite(v)) {
            customRowsDraft.value = v;
        }
    },
);

function applyCustomRows() {
    let n = Math.round(Number(customRowsDraft.value));
    if (! Number.isFinite(n)) {
        return;
    }
    n = Math.min(Math.max(n, props.customRowsMin), props.customRowsMax);
    customRowsDraft.value = n;
    emit("page", { first: 0, rows: n, page: 0 });
}

/** Class internal (tipografi) + prop `paginatorClass` untuk tema/layout per halaman */
const paginatorRootClasses = computed(() => {
    const extra = props.paginatorClass?.trim();
    return [
        "app-paginator-bar",
        `app-paginator-bar--${effectiveVariant.value}`,
        ...(extra ? extra.split(/\s+/) : []),
    ];
});

/**
 * Nomor halaman 1..pageCount untuk tombol; null = ellipsis.
 */
function paginatorPageButtons(page0, pageCount) {
    if (pageCount <= 0) {
        return [];
    }
    if (pageCount <= 7) {
        return Array.from({ length: pageCount }, (_, i) => i + 1);
    }
    const cur = page0 + 1;
    const set = new Set([1, pageCount]);
    for (let p = cur - 2; p <= cur + 2; p++) {
        if (p >= 1 && p <= pageCount) {
            set.add(p);
        }
    }
    const sorted = [...set].sort((a, b) => a - b);
    const out = [];
    let prev = 0;
    for (const p of sorted) {
        if (prev > 0 && p - prev > 1) {
            out.push(null);
        }
        out.push(p);
        prev = p;
    }
    return out;
}

function onPage(event) {
    emit("page", event);
}
</script>

<template>
    <Paginator :class="paginatorRootClasses" :rows="rows" :rows-per-page-options="rowsPerPageOptions"
        :total-records="totalRecords" :first="first" @page="onPage">
        <template #container="{
            first: slotFirst,
            last,
            page,
            pageCount,
            rows: slotRows,
            totalRecords: slotTotal,
            prevPageCallback,
            nextPageCallback,
            firstPageCallback,
            lastPageCallback,
            rowChangeCallback,
            changePageCallback,
        }">
            <div
                class="flex flex-column sm:flex-row flex-wrap align-items-stretch sm:align-items-center justify-content-between gap-3 py-0 px-0 w-full">
                <div class="flex flex-column gap-2 min-w-0">
                    <div class="flex flex-wrap align-items-center gap-2">
                        <label class="text-sm text-color-secondary white-space-nowrap" :for="rowsDropdownId">
                            Baris per halaman
                        </label>
                        <Select
                            :input-id="rowsDropdownId"
                            :model-value="slotRows"
                            :options="rowsPerPageDropdownOptions"
                            option-label="label"
                            option-value="value"
                            size="small"
                            class="fw-paginator-rows-dropdown"
                            :pt="{ root: { class: 'text-sm' } }"
                            @update:model-value="rowChangeCallback"
                        />
                        <span
                            v-if="effectiveVariant !== 'minimal'"
                            class="text-sm text-color-secondary app-paginator-bar__summary"
                        >
                            <template v-if="slotTotal === 0">Tidak ada data untuk ditampilkan.</template>
                            <template v-else-if="effectiveVariant === 'compact'">
                                <strong class="text-color">{{ slotFirst }}–{{ last }}</strong>
                                /
                                <strong class="text-color">{{ slotTotal.toLocaleString("id-ID") }}</strong>
                            </template>
                            <template v-else>
                                Menampilkan
                                <strong class="text-color">{{ slotFirst }}</strong>
                                –
                                <strong class="text-color">{{ last }}</strong>
                                dari
                                <strong class="text-color">{{
                                    slotTotal.toLocaleString("id-ID")
                                }}</strong>
                                {{ recordLabel }}
                            </template>
                        </span>
                        <div
                            v-if="allowCustomRows"
                            class="flex flex-wrap align-items-center gap-2 mt-2 sm:mt-0 w-full sm:w-auto"
                        >
                            <span class="text-sm text-color-secondary white-space-nowrap">Atau isi sendiri</span>
                            <InputNumber
                                v-model="customRowsDraft"
                                :min="customRowsMin"
                                :max="customRowsMax"
                                :use-grouping="false"
                                input-class="text-sm"
                                class="w-full sm:w-8rem"
                                size="small"
                                :aria-label="'Jumlah baris per halaman (' + customRowsMin + '–' + customRowsMax + ')'"
                                @keydown.enter.prevent="applyCustomRows"
                            />
                            <Button
                                label="Terapkan"
                                size="small"
                                severity="secondary"
                                type="button"
                                @click="applyCustomRows"
                            />
                        </div>
                    </div>
                </div>
                <div class="flex flex-wrap align-items-center justify-content-end gap-1" role="navigation"
                    :aria-label="navAriaLabel">
                    <Button icon="pi pi-angle-double-left" text rounded size="small"
                        :disabled="page <= 0 || pageCount <= 1" aria-label="Halaman pertama"
                        @click="firstPageCallback()" />
                    <Button icon="pi pi-angle-left" text rounded size="small" :disabled="page <= 0 || pageCount <= 1"
                        aria-label="Halaman sebelumnya" @click="prevPageCallback()" />
                    <template v-for="(pItem, idx) in paginatorPageButtons(
                        page,
                        pageCount,
                    )" :key="'p-' + idx + '-' + (pItem ?? 'e')">
                        <span v-if="pItem === null" class="px-1 text-sm text-color-secondary select-none"
                            aria-hidden="true">…</span>
                        <Button v-else :label="String(pItem)" :severity="page === pItem - 1 ? 'primary' : 'secondary'
                            " :variant="page === pItem - 1 ? 'flat' : 'outlined'" size="small"
                            class="fw-paginator-page-btn text-xs" :aria-label="'Halaman ' + pItem" :aria-current="page === pItem - 1 ? 'page' : undefined
                                " @click="changePageCallback(pItem - 1)" />
                    </template>
                    <Button icon="pi pi-angle-right" text rounded size="small"
                        :disabled="page >= pageCount - 1 || pageCount <= 1" aria-label="Halaman berikutnya"
                        @click="nextPageCallback()" />
                    <Button icon="pi pi-angle-double-right" text rounded size="small"
                        :disabled="page >= pageCount - 1 || pageCount <= 1" aria-label="Halaman terakhir"
                        @click="lastPageCallback()" />
                </div>
            </div>
        </template>
    </Paginator>
</template>

<style scoped>
/* Class internal — selalu ada; tidak mengandalkan nilai dinamis `paginatorClass` */
.app-paginator-bar {
    font-size: var(--fw-font-size-md);
    padding: 0;
}

.app-paginator-bar--compact {
    font-size: var(--fw-font-size-sm, 12px);
}

.app-paginator-bar--compact :deep(.fw-paginator-page-btn) {
    min-width: 1.75rem;
    padding-inline: 0.25rem;
}

.app-paginator-bar--minimal .app-paginator-bar__summary {
    display: none;
}
</style>
