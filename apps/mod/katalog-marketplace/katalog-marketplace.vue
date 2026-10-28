<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Select from 'primevue/select';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorInstansiContext } from '@/composables/useActorInstansiContext';
import { useApi } from '@/composables/useApi';
import { useKatalogMarketplaceView } from '@/composables/useKatalogMarketplaceView';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './katalog-marketplace.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'katalog-marketplace';

/** Payload array dari respons list. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Dispatcher + formatter. */
const { module } = useApi();
/** Konteks instansi actor (`user_instansi`), tanpa jabatan. */
const {
    instansiOptions,
    activeInstansiId,
    workContextError,
    needsInstansiPicker,
    withWorkContext,
    loadInstansiOptions,
    setActiveInstansiId,
} = useActorInstansiContext(MODULE_ID);
/** Opsi Select instansi. */
const instansiSelect = computed(() =>
    instansiOptions.value.map((row) => ({
        label: String(row.instansi_nama ?? row.instansi_singkat ?? row.instansi_id ?? 'Instansi'),
        value: String(row.instansi_id),
    })),
);
/** Filter instansi + muat ulang grid. */
const instansiFilter = computed({
    get: () => activeInstansiId.value,
    set: (v) => {
        setActiveInstansiId(v);
        void loadBrowse();
    },
});
/** API modul dengan `instansi_id`. */
function api(option, action, data = {}) {
    return module(MODULE_ID, option, action, withWorkContext(data));
}
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();
const { openKatalogMarketplaceView } = useKatalogMarketplaceView(MODULE_ID);

/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
    const id = String(moduleId ?? '').trim();
    if (!id || !Array.isArray(nodes)) return null;
    for (const node of nodes) {
        if (!node || typeof node !== 'object') continue;
        if (String(node.module_id ?? '') === id) return node;
        const found = findAuthModuleById(node.children, moduleId);
        if (found) return found;
    }
    return null;
}

/** Baris metadata modul ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul dari fw_modules.name. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Marketplace Katalog');
/** Subjudul dari fw_modules.description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat grid. */
const loading = ref(false);
/** Kartu produk. */
const rows = ref([]);
/** Total hasil browse. */
const total = ref(0);
/** Halaman aktif. */
const page = ref(1);
/** Ukuran halaman grid. */
const limit = ref(24);
/** Kata kunci input. */
const keyword = ref('');
/** Kata kunci diterapkan. */
const appliedKeyword = ref('');

/** Muat produk published. */
async function loadBrowse() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await api('item', 'browse', {
            page: page.value,
            limit: limit.value,
            keyword: appliedKeyword.value,
        });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? 0);
    } catch (e) {
        pageError.value = formatUserFacingError(e);
        rows.value = [];
        total.value = 0;
    } finally {
        loading.value = false;
    }
}

/** Terapkan pencarian. */
function applySearch() {
    appliedKeyword.value = String(keyword.value ?? '').trim();
    page.value = 1;
    void loadBrowse();
}

/** Offset baris pertama untuk paginator (0-based). */
const first = computed(() => (page.value - 1) * limit.value);

/** Ganti halaman paginator. */
function onPage(event) {
    page.value = (event.page ?? 0) + 1;
    if (event.rows) limit.value = event.rows;
    void loadBrowse();
}

onMounted(async () => {
    const ok = await loadInstansiOptions();
    if (!ok) {
        pageError.value = workContextError.value || 'Instansi belum terpasang pada akun Anda.';
        return;
    }
    void loadBrowse();
});
</script>

<template>
    <div class="module-katalog-marketplace">
        <div class="km-page">
            <nav v-if="breadcrumbGroup" class="km-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home km-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="km-crumb-sep">›</span>
                <span class="km-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header class="km-header">
                <div>
                    <h1 class="km-title">{{ moduleTitle }}</h1>
                </div>
            </header>

            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

                <div v-if="needsInstansiPicker" class="km-instansi" style="margin-bottom: .75rem; max-width: 22rem;">
                    <label for="wc-instansi" style="display:block;font-size:.75rem;margin-bottom:.25rem;opacity:.8;">Instansi</label>
                    <Select
                        id="wc-instansi"
                        v-model="instansiFilter"
                        :options="instansiSelect"
                        option-label="label"
                        option-value="value"
                        placeholder="Pilih instansi…"
                        size="small"
                        class="w-full"
                    />
                </div>

            <section class="km-card km-toolbar">
                <IconField class="km-search">
                    <InputIcon class="pi pi-search" />
                    <InputText
                        v-model="keyword"
                        size="small"
                        class="w-full"
                        placeholder="Cari produk, vendor, kategori…"
                        @keyup.enter="applySearch"
                    />
                </IconField>
                <Button label="Cari" icon="pi pi-search" size="small" @click="applySearch" />
                <Button
                    icon="pi pi-refresh"
                    severity="secondary"
                    outlined
                    size="small"
                    aria-label="Muat ulang"
                    @click="loadBrowse"
                />
            </section>

            <div v-if="loading && !rows.length" class="km-loading">
                <ProgressSpinner style="width: 2.5rem; height: 2.5rem" />
            </div>

            <section v-else class="km-grid">
                <button
                    v-for="item in rows"
                    :key="item.katalog_item_id"
                    type="button"
                    class="km-product-card"
                    @click="openKatalogMarketplaceView({ ...item, instansi_id: activeInstansiId })"
                >
                    <div class="km-product-icon" aria-hidden="true">
                        <i class="pi pi-shopping-bag" />
                    </div>
                    <h3 class="km-product-name">{{ item.katalog_item_nama }}</h3>
                    <p class="km-product-vendor">{{ item.vendor_nama || 'Penyedia' }}</p>
                    <p class="km-product-price">{{ formatRupiah(item.katalog_item_harga) }}</p>
                    <p v-if="item.katalog_item_kategori" class="km-product-cat">{{ item.katalog_item_kategori }}</p>
                </button>
                <p v-if="!loading && !rows.length" class="km-empty">Tidak ada produk yang cocok.</p>
            </section>

            <footer v-if="total > limit" class="km-pager">
                <AppPaginatorBar
                    :first="first"
                    :rows="limit"
                    :total-records="total"
                    record-label="produk"
                    @page="onPage"
                />
            </footer>
        </div>
    </div>
</template>
