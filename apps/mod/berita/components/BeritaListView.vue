<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useUtils } from '@/composables/useUtils';
import KategoriDialog from './KategoriDialog.vue';
import RefStatusTag from './RefStatusTag.vue';

const props = defineProps({
    /** Modul daftar, sama dengan folder. */
    moduleId: { type: String, required: true },
    /** Judul dari metadata modul. */
    moduleTitle: { type: String, default: 'Berita' },
    /** Subjudul dari metadata modul. */
    moduleSubtitle: { type: String, default: '' },
    /** Nama grup menu untuk breadcrumb. */
    breadcrumbGroup: { type: String, default: '' },
});

const emit = defineEmits(['add', 'view', 'edit', 'delete', 'error']);

/** Dispatcher dan formatter tanggal. */
const { module } = useApi();
const { formatDate, formatUserFacingError } = useUtils();
/** Tampilkan atau sembunyikan kartu ringkasan. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

/** Baris tabel. */
const rows = ref([]);
/** Sedang memuat. */
const loading = ref(false);
/** Halaman saat ini. */
const page = ref(1);
/** Jumlah baris per halaman. */
const limit = ref(10);
/** Jumlah seluruh baris sesuai filter. */
const total = ref(0);
/** Kata kunci yang sudah dikirim ke server. */
const appliedKeyword = ref('');
/** Kotak cari sebelum Enter. */
const keyword = ref('');
/** Saringan jenis. Null = semua. */
const jenis = ref(null);
/** Saringan status. Null = semua. */
const status = ref(null);
/** Kolom urut whitelist server. */
const sortField = ref('terbit');
/** Arah urut. */
const sortOrder = ref('desc');
/** Angka kartu ringkasan. */
const summary = ref({ total: 0, draf: 0, terbit: 0, arsip: 0, can_manage: false });
/** Dialog kategori. */
const showKategori = ref(false);

/** Pilihan jenis tulisan. */
const jenisOptions = [
    { label: 'Berita', value: 'berita' },
    { label: 'Pengumuman', value: 'pengumuman' },
];
/** Pilihan status. */
const statusOptions = [
    { label: 'Draf', value: 'draf' },
    { label: 'Terbit', value: 'terbit' },
    { label: 'Arsip', value: 'arsip' },
];
/** Pilihan ukuran halaman. */
const limitOptions = [10, 20, 50];

/** Pengelola boleh menulis. Pembaca hanya melihat yang ditujukan kepadanya. */
const canManage = computed(() => summary.value.can_manage === true);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(Math.ceil(total.value / limit.value) || 1, 1));
/** Jendela nomor halaman. */
const pageButtons = computed(() => {
    const start = Math.max(1, Math.min(page.value - 2, pageCount.value - 4));
    const end = Math.min(pageCount.value, start + 4);
    const list = [];
    for (let n = Math.max(1, end - 4); n <= end; n += 1) list.push(n);
    return list;
});
/** Rentang baris yang sedang tampil. */
const rangeLabel = computed(() => {
    if (!total.value) return '0 dari 0';
    const from = (page.value - 1) * limit.value + 1;
    const to = Math.min(page.value * limit.value, total.value);
    return `${from}–${to} dari ${total.value}`;
});

/** Payload daftar: array langsung atau bungkus lama. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Muat satu halaman dari server. */
async function load() {
    loading.value = true;
    emit('error', '');
    try {
        const res = await module(props.moduleId, 'data', 'list', {
            page: page.value,
            limit: limit.value,
            keyword: appliedKeyword.value,
            jenis: jenis.value || '',
            status: status.value || '',
            sort_field: sortField.value,
            sort_order: sortOrder.value,
        });
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? 0);
        summary.value = res.summary ?? summary.value;
    } catch (e) {
        rows.value = [];
        emit('error', formatUserFacingError(e));
    } finally {
        loading.value = false;
    }
}

/** Terapkan kata kunci. */
function applySearch() {
    appliedKeyword.value = keyword.value.trim();
    page.value = 1;
    void load();
}

/** Ubah saringan dan kembali ke halaman pertama. */
function applyFilter() {
    page.value = 1;
    void load();
}

/** Urutan kolom dari DataTable. */
function onSort(event) {
    sortField.value = String(event.sortField || 'terbit');
    sortOrder.value = event.sortOrder === 1 ? 'asc' : 'desc';
    page.value = 1;
    void load();
}

/** Pindah halaman. */
function goPage(next) {
    page.value = Math.min(Math.max(next, 1), pageCount.value);
    void load();
}

/** Label jenis untuk sel. */
function jenisLabel(value) {
    return value === 'pengumuman' ? 'Pengumuman' : 'Berita';
}

/** Tanggal tayang, atau tanggal dibuat bila belum terbit. */
function tanggal(row) {
    const value = row.berita_terbit_pada || row.created_at;
    return value ? formatDate(value, 'DM3Y') : '—';
}

defineExpose({ reload: load });
onMounted(() => { void load(); });
</script>

<template>
    <div class="pl-page">
        <nav class="pl-crumbs" aria-label="Jejak">
            <i class="pi pi-home" aria-hidden="true"></i>
            <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
            <span v-if="breadcrumbGroup" class="pl-crumbs-sep">›</span>
            <strong>{{ moduleTitle }}</strong>
        </nav>

        <header class="pl-head">
            <div>
                <h1 class="pl-title">{{ moduleTitle }}</h1>
                <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
            </div>
            <div class="pl-actions">
                <Button :icon="summaryToggleIcon" :aria-label="summaryToggleLabel" severity="secondary" outlined size="small" @click="toggleSummary" />
                <Button v-if="canManage" label="Kategori" icon="pi pi-sitemap" severity="secondary" outlined size="small" @click="showKategori = true" />
                <Button v-if="canManage" label="Tulis berita" icon="pi pi-plus" size="small" @click="emit('add')" />
            </div>
        </header>

        <section v-if="showSummary" class="pl-kpis">
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-megaphone"></i></span><span><small class="pl-kpi-label">Semua</small><strong class="pl-kpi-value">{{ summary.total }}</strong></span></article>
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle"></i></span><span><small class="pl-kpi-label">Terbit</small><strong class="pl-kpi-value">{{ summary.terbit }}</strong></span></article>
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-pencil"></i></span><span><small class="pl-kpi-label">Draf</small><strong class="pl-kpi-value">{{ summary.draf }}</strong></span></article>
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--slate"><i class="pi pi-inbox"></i></span><span><small class="pl-kpi-label">Arsip</small><strong class="pl-kpi-value">{{ summary.arsip }}</strong></span></article>
        </section>

        <section class="pl-filters">
            <div class="pl-filter">
                <label>Jenis</label>
                <Select v-model="jenis" :options="jenisOptions" option-label="label" option-value="value" placeholder="Semua jenis" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-filter">
                <label>Status</label>
                <Select v-model="status" :options="statusOptions" option-label="label" option-value="value" placeholder="Semua status" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-search">
                <label>Cari</label>
                <IconField>
                    <InputIcon class="pi pi-search" />
                    <InputText v-model="keyword" size="small" placeholder="Judul atau ringkasan" @keyup.enter="applySearch" />
                </IconField>
            </div>
            <Button icon="pi pi-search" aria-label="Cari" size="small" @click="applySearch" />
            <Button icon="pi pi-refresh" aria-label="Muat ulang" severity="secondary" outlined size="small" @click="load" />
        </section>

        <section class="pl-card">
            <div class="pl-table-scroll">
                <DataTable
                    :value="rows"
                    data-key="berita_id"
                    lazy
                    size="small"
                    striped-rows
                    :loading="loading"
                    removable-sort
                    @sort="onSort"
                >
                    <Column header="Judul" field="judul" sortable style="min-width: 16rem">
                        <template #body="{ data }">
                            <button type="button" class="pl-title-link" @click="emit('view', data)">
                                <i v-if="data.berita_sematkan" class="pi pi-bookmark" aria-hidden="true"></i>
                                <AppHighlightText :text="data.berita_judul" :keyword="appliedKeyword" />
                            </button>
                            <small class="pl-muted">{{ data.berita_nomor }}<template v-if="data.kategori_nama"> · {{ data.kategori_nama }}</template></small>
                        </template>
                    </Column>
                    <Column header="Jenis" field="jenis" sortable>
                        <template #body="{ data }">{{ jenisLabel(data.berita_jenis) }}</template>
                    </Column>
                    <Column header="Tujuan pembaca" style="min-width: 14rem">
                        <template #body="{ data }"><span class="pl-clip" :title="data.audiens_ringkas">{{ data.audiens_ringkas || '—' }}</span></template>
                    </Column>
                    <Column header="Status" field="status" sortable>
                        <template #body="{ data }"><RefStatusTag :status="data.berita_status" /></template>
                    </Column>
                    <Column header="Tanggal" field="terbit" sortable>
                        <template #body="{ data }">{{ tanggal(data) }}</template>
                    </Column>
                    <Column header="Aksi" style="width: 8rem">
                        <template #body="{ data }">
                            <div class="pl-row-actions">
                                <Button icon="pi pi-eye" text rounded size="small" aria-label="Baca" @click="emit('view', data)" />
                                <Button v-if="canManage" icon="pi pi-pencil" text rounded size="small" aria-label="Ubah" @click="emit('edit', data)" />
                                <Button v-if="canManage" icon="pi pi-trash" text rounded severity="danger" size="small" aria-label="Hapus" @click="emit('delete', data)" />
                            </div>
                        </template>
                    </Column>
                    <template #empty>
                        <p class="pl-empty">Belum ada berita pada saringan ini.</p>
                    </template>
                </DataTable>
            </div>
            <footer class="pl-pager">
                <div class="pl-pager-left">
                    <label>Baris per halaman</label>
                    <Select v-model="limit" :options="limitOptions" size="small" @change="applyFilter" />
                    <span>{{ rangeLabel }}</span>
                </div>
                <div class="pl-pager-right">
                    <button type="button" class="pl-page-btn" :disabled="page <= 1" aria-label="Halaman sebelumnya" @click="goPage(page - 1)">‹</button>
                    <button v-for="n in pageButtons" :key="n" type="button" class="pl-page-btn" :class="{ 'pl-page-btn--on': n === page }" @click="goPage(n)">{{ n }}</button>
                    <button type="button" class="pl-page-btn" :disabled="page >= pageCount" aria-label="Halaman berikutnya" @click="goPage(page + 1)">›</button>
                </div>
            </footer>
        </section>

        <KategoriDialog v-model:visible="showKategori" :module-id="moduleId" @saved="load" />
    </div>
</template>
