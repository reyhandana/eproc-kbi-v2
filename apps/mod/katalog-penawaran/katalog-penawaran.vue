<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useKatalogPenawaranView } from '@/composables/useKatalogPenawaranView';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './katalog-penawaran.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'katalog-penawaran';

/** Label status header RFQ. */
const STATUS_LABEL = {
    draft: 'Draf',
    dibuka: 'Dibuka',
    evaluasi: 'Evaluasi',
    selesai: 'Selesai',
    batal: 'Dibatalkan',
    kedaluwarsa: 'Kedaluwarsa',
};

/** Opsi filter status. */
const statusOptions = [
    { label: 'Semua status', value: '' },
    ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value })),
];

/** Payload array dari respons list. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Severity Tag per status. */
function statusSeverity(status) {
    const s = String(status ?? '');
    if (s === 'selesai') return 'success';
    if (s === 'evaluasi' || s === 'dibuka') return 'warn';
    if (s === 'batal' || s === 'kedaluwarsa') return 'danger';
    return 'secondary';
}

/** Dispatcher + formatter. */
const { module } = useApi();
/** Konteks jabatan aktif. */
const {
    jabatanOptions,
    activeUserJabatanId,
    workContextError,
    needsJabatanPicker,
    withWorkContext,
    loadJabatanOptions,
    setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
/** Opsi Select jabatan. */
const jabatanSelect = computed(() =>
    jabatanOptions.value.map((j) => ({
        label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
        value: String(j.user_jabatan_id),
    })),
);
/** Filter jabatan + reload. */
const jabatanFilter = computed({
    get: () => activeUserJabatanId.value,
    set: (v) => {
        setActiveUserJabatanId(v);
        void loadList();
    },
});
/** API modul dengan user_jabatan_id. */
function api(option, action, data = {}) {
    return module(MODULE_ID, option, action, withWorkContext(data));
}
const { formatUserFacingError, formatDate } = useUtils();
const auth = useAuthStore();
const { openKatalogPenawaranView } = useKatalogPenawaranView(MODULE_ID);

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

/** Metadata modul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Penawaran');
/** Subjudul. */
const moduleSubtitle = computed(
    () => String(fwModule.value?.description ?? '').trim() || 'Kelola permintaan penawaran multi-vendor.',
);
/** Grup breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Error halaman. */
const pageError = ref('');
/** Loading tabel. */
const loading = ref(false);
/** Baris. */
const rows = ref([]);
/** Total. */
const total = ref(0);
/** Halaman. */
const page = ref(1);
/** Limit. */
const limit = ref(25);
/** Keyword input. */
const keyword = ref('');
/** Keyword diterapkan. */
const appliedKeyword = ref('');
/** Filter status. */
const statusFilter = ref('');

/** Muat daftar RFQ. */
async function loadList() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await api('penawaran', 'list', {
            page: page.value,
            limit: limit.value,
            keyword: appliedKeyword.value,
            status: statusFilter.value,
        });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? res.result?.total ?? 0);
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
    void loadList();
}

/** Offset paginator. */
const first = computed(() => (page.value - 1) * limit.value);

/** Ganti halaman. */
function onPage(event) {
    page.value = (event.page ?? 0) + 1;
    if (event.rows) limit.value = event.rows;
    void loadList();
}

onMounted(async () => {
    const ok = await loadJabatanOptions();
    if (!ok) {
        pageError.value = workContextError.value || 'Konteks jabatan tidak tersedia.';
        return;
    }
    void loadList();
});
</script>

<template>
    <div class="module-katalog-penawaran">
        <div class="ek-page">
            <nav v-if="breadcrumbGroup" class="ek-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home ek-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="ek-crumb-sep">›</span>
                <span class="ek-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header class="ek-header">
                <div>
                    <h1 class="ek-title">{{ moduleTitle }}</h1>
                </div>
            </header>

            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

                <div v-if="needsJabatanPicker" class="km-jabatan" style="margin-bottom: .75rem; max-width: 22rem;">
                    <label for="wc-jabatan" style="display:block;font-size:.75rem;margin-bottom:.25rem;opacity:.8;">Jabatan aktif</label>
                    <Select
                        id="wc-jabatan"
                        v-model="jabatanFilter"
                        :options="jabatanSelect"
                        option-label="label"
                        option-value="value"
                        placeholder="Pilih jabatan…"
                        size="small"
                        class="w-full"
                    />
                </div>

            <section class="ek-card ek-filter">
                <Select
                    v-model="statusFilter"
                    :options="statusOptions"
                    option-label="label"
                    option-value="value"
                    placeholder="Semua status"
                    size="small"
                    class="ek-status"
                    @change="
                        page = 1;
                        loadList();
                    "
                />
                <IconField class="ek-search">
                    <InputIcon class="pi pi-search" />
                    <InputText
                        v-model="keyword"
                        size="small"
                        class="w-full"
                        placeholder="Cari kode atau judul…"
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
                    @click="loadList"
                />
            </section>

            <section class="ek-card ek-table-card">
                <div class="ek-table-scroll">
                    <DataTable
                        :value="rows"
                        :loading="loading"
                        data-key="katalog_penawaran_id"
                        size="small"
                        striped-rows
                        lazy
                    >
                        <Column header="Kode / Judul" style="min-width: 14rem">
                            <template #body="{ data }">
                                <button
                                    type="button"
                                    class="ek-link"
                                    @click="openKatalogPenawaranView({ ...data, user_jabatan_id: activeUserJabatanId })"
                                >
                                    {{ data.katalog_penawaran_kode }}
                                </button>
                                <div class="ek-sub">{{ data.katalog_penawaran_judul }}</div>
                            </template>
                        </Column>
                        <Column header="Status" style="width: 9rem">
                            <template #body="{ data }">
                                <Tag
                                    :value="STATUS_LABEL[data.katalog_penawaran_status] || data.katalog_penawaran_status"
                                    :severity="statusSeverity(data.katalog_penawaran_status)"
                                />
                            </template>
                        </Column>
                        <Column header="Vendor" style="width: 6rem">
                            <template #body="{ data }">
                                {{ data.vendor_count ?? '—' }}
                            </template>
                        </Column>
                        <Column header="Butuh" style="width: 8rem">
                            <template #body="{ data }">
                                {{
                                    data.katalog_penawaran_tanggal_butuh
                                        ? formatDate(data.katalog_penawaran_tanggal_butuh, 'DM3Y')
                                        : '—'
                                }}
                            </template>
                        </Column>
                        <Column header="Aksi" style="width: 5rem">
                            <template #body="{ data }">
                                <Button
                                    icon="pi pi-eye"
                                    text
                                    rounded
                                    size="small"
                                    aria-label="Lihat detail"
                                    @click="openKatalogPenawaranView({ ...data, user_jabatan_id: activeUserJabatanId })"
                                />
                            </template>
                        </Column>
                        <template #empty>
                            <p class="ek-empty">Belum ada permintaan penawaran.</p>
                        </template>
                    </DataTable>
                </div>
                <footer v-if="total > 0" class="ek-pager">
                    <AppPaginatorBar
                        :first="first"
                        :rows="limit"
                        :total-records="total"
                        record-label="penawaran"
                        @page="onPage"
                    />
                </footer>
            </section>
        </div>
    </div>
</template>
