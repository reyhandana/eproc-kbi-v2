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
import { useKatalogKontrakView } from '@/composables/useKatalogKontrakView';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './katalog-kontrak.css';

/** ID modul. */
const MODULE_ID = 'katalog-kontrak';

/** Label status. */
const STATUS_LABEL = { draft: 'Draf', aktif: 'Aktif', selesai: 'Selesai', batal: 'Dibatalkan' };
/** Label sumber. */
const SUMBER_LABEL = { langsung: 'Beli langsung', penawaran: 'Hasil penawaran' };

/** Opsi filter. */
const statusOptions = [
    { label: 'Semua status', value: '' },
    ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value })),
];

/** Unwrap list. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Severity tag. */
function statusSeverity(status) {
    const s = String(status ?? '');
    if (s === 'aktif') return 'success';
    if (s === 'selesai') return 'info';
    if (s === 'batal') return 'danger';
    return 'secondary';
}

/** API. */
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
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const auth = useAuthStore();
const { openKatalogKontrakView } = useKatalogKontrakView(MODULE_ID);

/** Cari modul boot. */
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

/** Metadata. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kontrak Katalog');
/** Subjudul. */
const moduleSubtitle = computed(
    () => String(fwModule.value?.description ?? '').trim() || 'Kontrak dari beli langsung atau penawaran.',
);
/** Breadcrumb. */
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** State list. */
const pageError = ref('');
const loading = ref(false);
const rows = ref([]);
const total = ref(0);
const page = ref(1);
const limit = ref(25);
const keyword = ref('');
const appliedKeyword = ref('');
const statusFilter = ref('');

/** Muat daftar. */
async function loadList() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await api('kontrak', 'list', {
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

/** Cari. */
function applySearch() {
    appliedKeyword.value = String(keyword.value ?? '').trim();
    page.value = 1;
    void loadList();
}

/** Offset. */
const first = computed(() => (page.value - 1) * limit.value);

/** Paginator. */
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
    <div class="module-katalog-kontrak">
        <div class="ek-page">
            <nav v-if="breadcrumbGroup" class="ek-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home ek-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="ek-crumb-sep">›</span>
                <span class="ek-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header>
                <h1 class="ek-title">{{ moduleTitle }}</h1>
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
                        placeholder="Cari kode, judul, vendor…"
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

            <section class="ek-card">
                <DataTable :value="rows" :loading="loading" data-key="katalog_kontrak_id" size="small" striped-rows lazy>
                    <Column header="Kode / Judul" style="min-width: 14rem">
                        <template #body="{ data }">
                            <button type="button" class="ek-link" @click="openKatalogKontrakView({ ...data, user_jabatan_id: activeUserJabatanId })">
                                {{ data.katalog_kontrak_kode }}
                            </button>
                            <div class="ek-sub">{{ data.katalog_kontrak_judul }}</div>
                        </template>
                    </Column>
                    <Column header="Penyedia" style="min-width: 10rem">
                        <template #body="{ data }">
                            {{ data.vendor_nama || '—' }}
                        </template>
                    </Column>
                    <Column header="Sumber" style="width: 8rem">
                        <template #body="{ data }">
                            {{ SUMBER_LABEL[data.katalog_kontrak_sumber] || data.katalog_kontrak_sumber }}
                        </template>
                    </Column>
                    <Column header="Nilai" style="width: 8rem">
                        <template #body="{ data }">
                            {{ formatRupiah(data.katalog_kontrak_nilai) }}
                        </template>
                    </Column>
                    <Column header="Status" style="width: 8rem">
                        <template #body="{ data }">
                            <Tag
                                :value="STATUS_LABEL[data.katalog_kontrak_status] || data.katalog_kontrak_status"
                                :severity="statusSeverity(data.katalog_kontrak_status)"
                            />
                        </template>
                    </Column>
                    <Column header="Mulai" style="width: 8rem">
                        <template #body="{ data }">
                            {{ data.katalog_kontrak_mulai ? formatDate(data.katalog_kontrak_mulai, 'DM3Y') : '—' }}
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
                                @click="openKatalogKontrakView({ ...data, user_jabatan_id: activeUserJabatanId })"
                            />
                        </template>
                    </Column>
                    <template #empty>
                        <p class="ek-empty">Belum ada kontrak katalog.</p>
                    </template>
                </DataTable>
                <footer v-if="total > 0" class="ek-pager">
                    <AppPaginatorBar
                        :first="first"
                        :rows="limit"
                        :total-records="total"
                        record-label="kontrak"
                        @page="onPage"
                    />
                </footer>
            </section>
        </div>
    </div>
</template>
