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
import AppFileDropzone from '@/components/ui/AppFileDropzone.vue';
import AppModalDialog from '@/components/ui/AppModalDialog.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import './vendor-katalog-kontrak.css';

/** ID modul. */
const MODULE_ID = 'vendor-katalog-kontrak';

/** Label status. */
const STATUS_LABEL = { draft: 'Draf', aktif: 'Aktif', selesai: 'Selesai', batal: 'Dibatalkan' };
const SUMBER_LABEL = { langsung: 'Beli langsung', penawaran: 'Hasil penawaran' };

/** Opsi filter. */
const statusOptions = [
    { label: 'Semua status', value: '' },
    ...Object.entries(STATUS_LABEL).map(([value, label]) => ({ label, value })),
];

/** Unwrap. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Severity. */
function statusSeverity(status) {
    const s = String(status ?? '');
    if (s === 'aktif') return 'success';
    if (s === 'batal') return 'danger';
    return 'secondary';
}

/** API. */
const { module, moduleWithFiles } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const auth = useAuthStore();

/** Cari modul. */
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kontrak Katalog');
const moduleSubtitle = computed(
    () => String(fwModule.value?.description ?? '').trim() || 'Kontrak e-katalog milik penyedia Anda.',
);
const breadcrumbGroup = computed(() => {
    const head = String(fwModule.value?.menu ?? '').split('/')[0];
    const parts = head.split(';');
    return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** State. */
const pageError = ref('');
const loading = ref(false);
const rows = ref([]);
const total = ref(0);
const page = ref(1);
const limit = ref(25);
const keyword = ref('');
const appliedKeyword = ref('');
const statusFilter = ref('');
/** Dialog detail. */
const detailVisible = ref(false);
/** Detail kontrak. */
const detail = ref(null);
/** Loading detail. */
const detailLoading = ref(false);
/** Error detail. */
const detailError = ref('');
/** Sedang unggah dokumen di dialog. */
const uploading = ref(false);
/** Galat unggah/hapus dokumen. */
const dokumenError = ref('');

/** Boleh kelola dokumen di dialog. */
const canManageDokumen = computed(() => Boolean(detail.value?.can_manage_dokumen));
/** Lampiran di dialog. */
const dokumen = computed(() => (Array.isArray(detail.value?.dokumen) ? detail.value.dokumen : []));

/** Muat. */
async function loadList() {
    loading.value = true;
    pageError.value = '';
    try {
        const res = await module(MODULE_ID, 'kontrak', 'list', {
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

const first = computed(() => (page.value - 1) * limit.value);

function onPage(event) {
    page.value = (event.page ?? 0) + 1;
    if (event.rows) limit.value = event.rows;
    void loadList();
}

/** Muat ulang detail kontrak di dialog. */
async function reloadDetail(kontrakId) {
    const id = String(kontrakId ?? detail.value?.katalog_kontrak_id ?? '').trim();
    if (!id) return;
    const res = await module(MODULE_ID, 'kontrak', 'get', { katalog_kontrak_id: id });
    detail.value = res.result?.result ?? res.result;
}

/** Buka detail milik vendor. */
async function openDetail(row) {
    detailVisible.value = true;
    detail.value = null;
    detailError.value = '';
    dokumenError.value = '';
    detailLoading.value = true;
    try {
        await reloadDetail(row.katalog_kontrak_id);
    } catch (e) {
        detailError.value = formatUserFacingError(e);
    } finally {
        detailLoading.value = false;
    }
}

/** Unggah lampiran dari dialog detail. */
async function handleDokumenSelect(file) {
    const id = String(detail.value?.katalog_kontrak_id ?? '').trim();
    if (!canManageDokumen.value || !id) return;
    uploading.value = true;
    dokumenError.value = '';
    try {
        const res = await moduleWithFiles(
            MODULE_ID,
            'kontrak',
            'dokumen_upload',
            { katalog_kontrak_id: id },
            { file },
        );
        toast.success(res.message || 'Dokumen diunggah.');
        await reloadDetail(id);
    } catch (e) {
        dokumenError.value = formatUserFacingError(e);
    } finally {
        uploading.value = false;
    }
}

/** Galat validasi dropzone. */
function handleDokumenInvalid(msg) {
    dokumenError.value = String(msg || 'Berkas tidak valid.');
}

/** Hapus lampiran dari dialog. */
async function handleDokumenDelete(row) {
    const docId = String(row?.katalog_kontrak_dokumen_id ?? '').trim();
    if (!docId || !canManageDokumen.value) return;
    const ok = await confirm('Hapus dokumen?', 'Berkas akan dihapus dari kontrak katalog.', 'Hapus');
    if (!ok) return;
    try {
        const res = await module(MODULE_ID, 'kontrak', 'dokumen_delete', {
            katalog_kontrak_dokumen_id: docId,
        });
        toast.success(res.message || 'Dokumen dihapus.');
        await reloadDetail(detail.value?.katalog_kontrak_id);
    } catch (e) {
        dokumenError.value = formatUserFacingError(e);
    }
}

onMounted(() => {
    void loadList();
});
</script>

<template>
    <div class="module-vendor-katalog-kontrak">
        <div class="ek-page">
            <nav v-if="breadcrumbGroup" class="ek-crumb" aria-label="Breadcrumb">
                <i class="pi pi-home ek-crumb-icon" aria-hidden="true" />
                <span>{{ breadcrumbGroup }}</span>
                <span class="ek-crumb-sep">›</span>
                <span class="ek-crumb-current">{{ moduleTitle }}</span>
            </nav>

            <header>
                <h1 class="ek-title">{{ moduleTitle }}</h1>
                <p v-if="moduleSubtitle" class="ek-subtitle">{{ moduleSubtitle }}</p>
            </header>

            <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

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

            <section class="ek-card">
                <DataTable :value="rows" :loading="loading" data-key="katalog_kontrak_id" size="small" striped-rows lazy>
                    <Column header="Kode / Judul" style="min-width: 14rem">
                        <template #body="{ data }">
                            <button type="button" class="ek-link" @click="openDetail(data)">
                                {{ data.katalog_kontrak_kode }}
                            </button>
                            <div class="ek-sub">{{ data.katalog_kontrak_judul }}</div>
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
                                aria-label="Lihat"
                                @click="openDetail(data)"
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

        <AppModalDialog
            v-model:visible="detailVisible"
            title="Detail kontrak"
            :subtitle="detail?.katalog_kontrak_kode || ''"
            variant="info"
            size="form"
            icon="pi pi-eye"
        >
            <AppPageAlert v-if="detailError">{{ detailError }}</AppPageAlert>
            <p v-if="detailLoading" class="ek-empty">Memuat…</p>
            <div v-else-if="detail">
                <p><strong>{{ detail.katalog_kontrak_judul }}</strong></p>
                <p class="ek-sub">
                    {{ SUMBER_LABEL[detail.katalog_kontrak_sumber] || detail.katalog_kontrak_sumber }}
                    · {{ STATUS_LABEL[detail.katalog_kontrak_status] || detail.katalog_kontrak_status }}
                    · {{ formatRupiah(detail.katalog_kontrak_nilai) }}
                </p>
                <ul class="ek-detail-items">
                    <li v-for="it in detail.items || []" :key="it.katalog_kontrak_item_id">
                        {{ it.katalog_kontrak_item_nama }} —
                        {{ it.katalog_kontrak_item_qty }} {{ it.katalog_kontrak_item_satuan || 'unit' }}
                        · {{ formatRupiah(it.katalog_kontrak_item_harga) }}
                    </li>
                </ul>
                <h3 class="ek-doc-title">Dokumen</h3>
                <AppPageAlert v-if="dokumenError">{{ dokumenError }}</AppPageAlert>
                <AppFileDropzone
                    v-if="canManageDokumen"
                    accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
                    :max-mb="10"
                    hint="PDF, gambar, atau Office · Maks. 10 MB"
                    :uploading="uploading"
                    @select="handleDokumenSelect"
                    @invalid="handleDokumenInvalid"
                />
                <ul v-if="dokumen.length" class="ek-doc-list">
                    <li v-for="d in dokumen" :key="d.katalog_kontrak_dokumen_id" class="ek-doc-item">
                        <a
                            class="ek-link"
                            :href="d.katalog_kontrak_dokumen_path"
                            target="_blank"
                            rel="noopener"
                        >{{ d.katalog_kontrak_dokumen_nama }}</a>
                        <Button
                            v-if="canManageDokumen"
                            icon="pi pi-trash"
                            severity="danger"
                            text
                            rounded
                            size="small"
                            aria-label="Hapus dokumen"
                            @click="handleDokumenDelete(d)"
                        />
                    </li>
                </ul>
                <p v-else class="ek-sub">Belum ada dokumen.</p>
            </div>
            <template #footer>
                <Button label="Tutup" severity="secondary" outlined size="small" @click="detailVisible = false" />
            </template>
        </AppModalDialog>
    </div>
</template>
