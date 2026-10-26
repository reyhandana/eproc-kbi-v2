<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useVendorKatalogEdit } from '@/composables/useVendorKatalogEdit';
import { useVendorKatalogView } from '@/composables/useVendorKatalogView';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './vendor-katalog.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-katalog';

/** Label status item katalog. */
const STATUS_LABEL = {
    draft: 'Draf',
    pending_review: 'Menunggu Review',
    published: 'Dipublikasikan',
    rejected: 'Ditolak',
    archived: 'Diarsipkan',
};

/** Opsi filter status. */
const statusOptions = [
    { label: 'Semua status', value: '' },
    { label: STATUS_LABEL.draft, value: 'draft' },
    { label: STATUS_LABEL.pending_review, value: 'pending_review' },
    { label: STATUS_LABEL.published, value: 'published' },
    { label: STATUS_LABEL.rejected, value: 'rejected' },
    { label: STATUS_LABEL.archived, value: 'archived' },
];

/** Payload array dari respons list. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Severity Tag PrimeVue per status. */
function statusSeverity(status) {
    const s = String(status ?? '');
    if (s === 'published') return 'success';
    if (s === 'pending_review') return 'warn';
    if (s === 'rejected') return 'danger';
    return 'secondary';
}

/** Apakah baris boleh diubah. */
function canEditRow(row) {
    const s = String(row?.katalog_item_status ?? '');
    return s === 'draft' || s === 'rejected';
}

/** Dispatcher API + formatter. */
const { module } = useApi();
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();
const { openVendorKatalogCreate, openVendorKatalogEdit } = useVendorKatalogEdit(MODULE_ID);
const { openVendorKatalogView } = useVendorKatalogView(MODULE_ID);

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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Katalog Saya');
/** Subjudul dari fw_modules.description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat tabel. */
const loading = ref(false);
/** Baris tabel. */
const rows = ref([]);
/** Total baris server. */
const total = ref(0);
/** Halaman aktif (1-based). */
const page = ref(1);
/** Ukuran halaman. */
const limit = ref(25);
/** Filter status terpilih. */
const filterStatus = ref('');
/** Kata kunci draft di input. */
const keyword = ref('');
/** Kata kunci yang sudah diterapkan. */
const appliedKeyword = ref('');
/** Kolom urut lazy table. */
const sortField = ref('updated_at');
/** Arah urut. */
const sortOrder = ref(-1);

/** Muat daftar item dari API. */
async function loadList() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'item', 'list', {
            page: page.value,
            limit: limit.value,
            keyword: appliedKeyword.value,
            status: filterStatus.value,
            sort_field: sortField.value,
            sort_order: sortOrder.value === 1 ? 'asc' : 'desc',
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

/** Terapkan pencarian dan muat ulang. */
function applySearch() {
    appliedKeyword.value = String(keyword.value ?? '').trim();
    page.value = 1;
    void loadList();
}

/** Handler sort lazy DataTable. */
function onSort(event) {
    sortField.value = String(event.sortField ?? 'updated_at');
    sortOrder.value = event.sortOrder ?? -1;
    void loadList();
}

/** Offset baris pertama untuk paginator (0-based). */
const first = computed(() => (page.value - 1) * limit.value);

/** Handler ganti halaman paginator. */
function onPage(event) {
    page.value = (event.page ?? 0) + 1;
    if (event.rows) limit.value = event.rows;
    void loadList();
}

/** Refresh setelah item disimpan di modul lain. */
function onItemSaved() {
    void loadList();
}

onMounted(() => {
    void loadList();
    window.addEventListener('fw:katalog-item-saved', onItemSaved);
});
onUnmounted(() => window.removeEventListener('fw:katalog-item-saved', onItemSaved));
</script>

<template>
    <div class="module-vendor-katalog">
        <div class="vk-page">
            <nav v-if="breadcrumbGroup" class="vk-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home vk-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="vk-crumb-sep">›</span>
                <span class="vk-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header class="vk-header">
                <div>
                    <h1 class="vk-title">{{ moduleTitle }}</h1>
                    <p v-if="moduleSubtitle" class="vk-subtitle">{{ moduleSubtitle }}</p>
                </div>
                <Button label="Tambah item" icon="pi pi-plus" size="small" @click="openVendorKatalogCreate()" />
            </header>

            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

            <section class="vk-card vk-filter">
                <div class="vk-filter-grid">
                    <div>
                        <label class="vk-label" for="vk-status">Status</label>
                        <Select
                            id="vk-status"
                            v-model="filterStatus"
                            :options="statusOptions"
                            option-label="label"
                            option-value="value"
                            placeholder="Semua status"
                            size="small"
                            class="w-full"
                            show-clear
                            @change="() => { page = 1; loadList(); }"
                        />
                    </div>
                    <div class="vk-filter-search">
                        <label class="vk-label" for="vk-keyword">Cari</label>
                        <IconField>
                            <InputIcon class="pi pi-search" />
                            <InputText
                                id="vk-keyword"
                                v-model="keyword"
                                size="small"
                                class="w-full"
                                placeholder="Kode, nama, kategori…"
                                @keyup.enter="applySearch"
                            />
                        </IconField>
                    </div>
                    <div class="vk-filter-actions">
                        <Button label="Terapkan" icon="pi pi-search" size="small" @click="applySearch" />
                        <Button
                            icon="pi pi-refresh"
                            severity="secondary"
                            outlined
                            size="small"
                            aria-label="Muat ulang"
                            @click="loadList"
                        />
                    </div>
                </div>
            </section>

            <section class="vk-card vk-table-card">
                <div class="vk-table-scroll">
                    <DataTable
                        :value="rows"
                        lazy
                        removable-sort
                        data-key="katalog_item_id"
                        :loading="loading"
                        :sort-field="sortField"
                        :sort-order="sortOrder"
                        size="small"
                        @sort="onSort"
                    >
                        <Column field="katalog_item_kode" header="Kode" sortable />
                        <Column field="katalog_item_nama" header="Nama" sortable />
                        <Column field="katalog_item_kategori" header="Kategori">
                            <template #body="{ data }">
                                {{ data.katalog_item_kategori || '—' }}
                            </template>
                        </Column>
                        <Column field="katalog_item_harga" header="Harga" sortable>
                            <template #body="{ data }">
                                {{ formatRupiah(data.katalog_item_harga) }}
                            </template>
                        </Column>
                        <Column field="katalog_item_status" header="Status" sortable>
                            <template #body="{ data }">
                                <Tag
                                    :value="STATUS_LABEL[data.katalog_item_status] || data.katalog_item_status"
                                    :severity="statusSeverity(data.katalog_item_status)"
                                />
                            </template>
                        </Column>
                        <Column header="Aksi" style="width: 7rem">
                            <template #body="{ data }">
                                <div class="vk-actions">
                                    <Button
                                        icon="pi pi-eye"
                                        text
                                        rounded
                                        size="small"
                                        aria-label="Lihat detail"
                                        @click="openVendorKatalogView(data)"
                                    />
                                    <Button
                                        v-if="canEditRow(data)"
                                        icon="pi pi-pencil"
                                        text
                                        rounded
                                        size="small"
                                        aria-label="Ubah item"
                                        @click="openVendorKatalogEdit(data)"
                                    />
                                </div>
                            </template>
                        </Column>
                        <template #empty>
                            <p class="vk-empty">Belum ada item katalog. Klik Tambah item untuk memulai.</p>
                        </template>
                    </DataTable>
                </div>
                <footer class="vk-pager">
                    <AppPaginatorBar
                        :first="first"
                        :rows="limit"
                        :total-records="total"
                        record-label="item"
                        @page="onPage"
                    />
                </footer>
            </section>
        </div>
    </div>
</template>
