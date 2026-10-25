<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';

const props = defineProps({
    /** Modul daftar, sama dengan folder. */
    moduleId: { type: String, required: true },
    /** Judul dari metadata modul. */
    moduleTitle: { type: String, default: 'Helpdesk' },
    /** Subjudul dari metadata modul. */
    moduleSubtitle: { type: String, default: '' },
    /** Nama grup menu untuk breadcrumb. */
    breadcrumbGroup: { type: String, default: '' },
    /** Penyedia boleh mengajukan tiket baru. */
    allowCreate: { type: Boolean, default: false },
    /** Tim pengadaan melihat nama penyedia. */
    showVendor: { type: Boolean, default: false },
});

const emit = defineEmits(['add', 'view', 'edit', 'error']);

/** Dispatcher dan formatter tanggal. */
const { module } = useApi();
const { formatDate, formatUserFacingError } = useUtils();
/** Tampilkan atau sembunyikan kartu ringkasan. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

/** Baris tabel. */
const rows = ref([]);
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang menyusun berkas ekspor. */
const exporting = ref(false);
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
/** Saringan status. Null = semua. */
const status = ref(null);
/** Saringan kategori. */
const kategori = ref(null);
/** Saringan urgensi. */
const prioritas = ref(null);
/** Kolom urut whitelist server. */
const sortField = ref('diperbarui');
/** Arah urut. */
const sortOrder = ref('desc');
/** Angka kartu dan pilihan kategori. */
const summary = ref({
    total: 0,
    antrean_pengadaan: 0,
    menunggu_vendor: 0,
    selesai: 0,
    draf: 0,
    terhubung: true,
    kategori: [],
});

/** Pilihan status. */
const statusOptions = [
    { label: 'Draf', value: 'draft' },
    { label: 'Terbuka', value: 'terbuka' },
    { label: 'Diproses', value: 'diproses' },
    { label: 'Menunggu penyedia', value: 'menunggu_vendor' },
    { label: 'Menunggu pengadaan', value: 'menunggu_pengadaan' },
    { label: 'Selesai', value: 'selesai' },
    { label: 'Ditutup', value: 'ditutup' },
];
/** Pilihan urgensi. */
const prioritasOptions = [
    { label: 'Rendah', value: 'rendah' },
    { label: 'Normal', value: 'normal' },
    { label: 'Tinggi', value: 'tinggi' },
    { label: 'Mendesak', value: 'mendesak' },
];
/** Pilihan ukuran halaman. */
const limitOptions = [10, 20, 50];

/** Akun penyedia yang belum tertaut tidak bisa mengajukan. */
const terhubung = computed(() => summary.value.terhubung !== false);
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
/** Arah panah PrimeVue. */
const tableSortOrder = computed(() => (sortOrder.value === 'asc' ? 1 : -1));

/** Payload daftar: array langsung atau bungkus lama. */
function unwrapList(data) {
    return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Saringan yang dikirim ke server. */
function filterPayload(extra = {}) {
    return {
        page: page.value,
        limit: limit.value,
        keyword: appliedKeyword.value,
        sort_field: sortField.value,
        sort_order: sortOrder.value,
        ...(status.value ? { helpdesk_tiket_status: status.value } : {}),
        ...(kategori.value ? { helpdesk_kategori_id: kategori.value } : {}),
        ...(prioritas.value ? { helpdesk_tiket_prioritas: prioritas.value } : {}),
        ...extra,
    };
}

/** Muat daftar sesuai saringan. */
async function load() {
    loading.value = true;
    try {
        const res = await module(props.moduleId, 'data', 'list', filterPayload());
        rows.value = unwrapList(res.result);
        total.value = Number(res.total ?? 0);
        summary.value = res.summary ?? summary.value;
        emit('error', '');
    } catch (e) {
        emit('error', formatUserFacingError(e));
    } finally {
        loading.value = false;
    }
}

/** Terapkan saringan dan kembali ke halaman pertama. */
function applyFilter() {
    page.value = 1;
    void load();
}

/** Kirim kata kunci. */
function applySearch() {
    appliedKeyword.value = keyword.value.trim();
    applyFilter();
}

/** Urutan kolom dari server. */
function onSort(event) {
    sortField.value = String(event.sortField || 'diperbarui');
    sortOrder.value = event.sortOrder === 1 ? 'asc' : 'desc';
    page.value = 1;
    void load();
}

/** Pindah halaman. */
function goPage(next) {
    page.value = Math.min(Math.max(next, 1), pageCount.value);
    void load();
}

/** Nada warna urgensi. */
function prioritasTone(value) {
    if (value === 'mendesak') return 'danger';
    if (value === 'tinggi') return 'warn';
    if (value === 'rendah') return 'inactive';
    return 'info';
}

/** Tanggal pembaruan singkat. */
function tanggal(row) {
    return row.updated_at ? formatDate(row.updated_at, 'DM3Y') : '—';
}

/** Sel pengadaan: kode dan judul, atau tanda tidak terkait. */
function paketTeks(row) {
    if (!row.paket_id) return 'Tidak terkait';
    return [row.paket_kode, row.paket_judul].filter(Boolean).join(' · ');
}

/** Kutip sel CSV. */
function csvCell(value) {
    return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

/** Unduh CSV sesuai saringan aktif. */
async function exportCsv() {
    exporting.value = true;
    try {
        const res = await module(props.moduleId, 'tiket', 'export', filterPayload({ page: 1, limit: 2000 }));
        const data = unwrapList(res.result);
        const header = ['Kode', 'Judul', 'Kategori', 'Urgensi', 'Status', 'Penyedia', 'Pengadaan', 'Diperbarui'];
        const lines = [header, ...data.map((row) => [
            row.helpdesk_tiket_kode,
            row.helpdesk_tiket_judul,
            row.kategori_nama,
            row.prioritas_label,
            row.status_label,
            row.vendor_nama,
            paketTeks(row),
            row.updated_at ? formatDate(row.updated_at, 'DM3Y') : '',
        ])];
        const csv = `\uFEFF${lines.map((cols) => cols.map(csvCell).join(',')).join('\n')}`;
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = 'tiket-helpdesk.csv';
        link.click();
        URL.revokeObjectURL(link.href);
    } catch (e) {
        emit('error', formatUserFacingError(e));
    } finally {
        exporting.value = false;
    }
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
                <Button :label="summaryToggleLabel" :icon="summaryToggleIcon" severity="secondary" outlined size="small" @click="toggleSummary" />
                <Button v-if="allowCreate && terhubung" label="Ajukan tiket" icon="pi pi-plus" size="small" @click="emit('add')" />
            </div>
        </header>

        <Message v-if="!terhubung" severity="warn" :closable="false">Akun ini belum terhubung ke data penyedia, jadi tiket belum bisa diajukan.</Message>

        <section v-if="showSummary" class="pl-kpis">
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-ticket"></i></span><span><small class="pl-kpi-label">Semua</small><strong class="pl-kpi-value">{{ summary.total }}</strong></span></article>
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-building"></i></span><span><small class="pl-kpi-label">Menunggu pengadaan</small><strong class="pl-kpi-value">{{ summary.antrean_pengadaan }}</strong></span></article>
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--slate"><i class="pi pi-user"></i></span><span><small class="pl-kpi-label">Menunggu penyedia</small><strong class="pl-kpi-value">{{ summary.menunggu_vendor }}</strong></span></article>
            <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle"></i></span><span><small class="pl-kpi-label">Selesai</small><strong class="pl-kpi-value">{{ summary.selesai }}</strong></span></article>
        </section>

        <section class="pl-filters">
            <div class="pl-filter">
                <label>Kategori</label>
                <Select v-model="kategori" :options="summary.kategori" option-label="helpdesk_kategori_nama" option-value="helpdesk_kategori_id" placeholder="Semua kategori" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-filter">
                <label>Status</label>
                <Select v-model="status" :options="statusOptions" option-label="label" option-value="value" placeholder="Semua status" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-filter">
                <label>Urgensi</label>
                <Select v-model="prioritas" :options="prioritasOptions" option-label="label" option-value="value" placeholder="Semua urgensi" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-search">
                <label>Cari</label>
                <IconField>
                    <InputIcon class="pi pi-search" />
                    <InputText v-model="keyword" size="small" placeholder="Kode, judul, atau pengadaan" @keyup.enter="applySearch" />
                </IconField>
            </div>
            <Button icon="pi pi-search" aria-label="Cari" size="small" @click="applySearch" />
            <Button icon="pi pi-download" label="Export" severity="secondary" outlined size="small" :loading="exporting" @click="exportCsv" />
            <Button icon="pi pi-refresh" aria-label="Muat ulang" severity="secondary" outlined size="small" @click="load" />
        </section>

        <section class="pl-card">
            <div class="pl-table-scroll">
                <DataTable
                    :value="rows"
                    data-key="helpdesk_tiket_id"
                    lazy
                    size="small"
                    striped-rows
                    :loading="loading"
                    removable-sort
                    :sort-field="sortField"
                    :sort-order="tableSortOrder"
                    @sort="onSort"
                >
                    <Column header="Tiket" field="judul" sortable style="min-width: 16rem">
                        <template #body="{ data }">
                            <button type="button" class="pl-title-link" @click="emit('view', data)">
                                <AppHighlightText :text="data.helpdesk_tiket_judul" :keyword="appliedKeyword" />
                            </button>
                            <small class="pl-muted">{{ data.helpdesk_tiket_kode }}<template v-if="data.kategori_nama"> · {{ data.kategori_nama }}</template></small>
                        </template>
                    </Column>
                    <Column v-if="showVendor" header="Penyedia" style="min-width: 10rem">
                        <template #body="{ data }">{{ data.vendor_nama || '—' }}</template>
                    </Column>
                    <Column header="Pengadaan" style="min-width: 12rem">
                        <template #body="{ data }"><span class="pl-clip">{{ paketTeks(data) }}</span></template>
                    </Column>
                    <Column header="Urgensi" field="prioritas" sortable>
                        <template #body="{ data }">
                            <span class="drc-status-tag" :class="'drc-status-tag--' + prioritasTone(data.helpdesk_tiket_prioritas)">{{ data.prioritas_label }}</span>
                        </template>
                    </Column>
                    <Column header="Status" field="status" sortable>
                        <template #body="{ data }"><RefStatusTag :status="data.helpdesk_tiket_status" /></template>
                    </Column>
                    <Column header="Diperbarui" field="diperbarui" sortable>
                        <template #body="{ data }">{{ tanggal(data) }}</template>
                    </Column>
                    <Column header="Aksi" style="width: 7rem">
                        <template #body="{ data }">
                            <div class="pl-row-actions">
                                <Button icon="pi pi-eye" text rounded size="small" aria-label="Lihat detail" @click="emit('view', data)" />
                                <Button v-if="data.can_edit" icon="pi pi-pencil" text rounded size="small" aria-label="Ubah" @click="emit('edit', data)" />
                            </div>
                        </template>
                    </Column>
                    <template #empty>
                        <p class="pl-empty">Belum ada tiket pada saringan ini.</p>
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
    </div>
</template>
