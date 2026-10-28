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
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';

const props = defineProps({
    /** Modul daftar, sama dengan folder. */
    moduleId: { type: String, required: true },
    /** Judul dari metadata modul. */
    moduleTitle: { type: String, default: 'Kotak Masuk' },
    /** Subjudul dari metadata modul. */
    moduleSubtitle: { type: String, default: '' },
    /** Nama grup menu untuk breadcrumb. */
    breadcrumbGroup: { type: String, default: '' },
    /** Gabungkan user_jabatan_id ke payload API. */
    withWorkContext: { type: Function, default: (p) => p ?? {} },
    /** Tampilkan Select jabatan (multi penempatan). */
    needsJabatanPicker: { type: Boolean, default: false },
    /** Opsi Select jabatan. */
    jabatanSelect: { type: Array, default: () => [] },
    /** UUID jabatan aktif. */
    activeUserJabatanId: { type: String, default: '' },
});

const emit = defineEmits(['view', 'error', 'jabatan-change']);

/** Dispatcher, toast, dan formatter tanggal. */
const { module } = useApi();
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
/** Tampilkan atau sembunyikan kartu ringkasan. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

/** Baris tabel. */
const rows = ref([]);
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang menandai semua sudah dibaca. */
const marking = ref(false);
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
/** Saringan publik atau untuk Anda. Null = semua. */
const cakupan = ref(null);
/** Saringan sudah atau belum dibaca. Null = semua. */
const baca = ref(null);
/** Kolom urut whitelist server. */
const sortField = ref('terbit');
/** Arah urut. */
const sortOrder = ref('desc');
/** Angka kartu ringkasan. */
const summary = ref({
    total: 0,
    belum_dibaca: 0,
    publik: 0,
    untuk_anda: 0,
});

/** Pilihan jenis tulisan. */
const jenisOptions = [
    { label: 'Berita', value: 'berita' },
    { label: 'Pengumuman', value: 'pengumuman' },
];
/** Pilihan asal tulisan. */
const cakupanOptions = [
    { label: 'Publik', value: 'publik' },
    { label: 'Untuk Anda', value: 'untuk_anda' },
];
/** Pilihan status baca. */
const bacaOptions = [
    { label: 'Belum dibaca', value: 'belum' },
    { label: 'Sudah dibaca', value: 'sudah' },
];
/** Pilihan ukuran halaman. */
const limitOptions = [10, 20, 50];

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
        const res = await module(
            props.moduleId,
            'data',
            'list',
            props.withWorkContext({
                page: page.value,
                limit: limit.value,
                keyword: appliedKeyword.value,
                jenis: jenis.value || '',
                cakupan: cakupan.value || '',
                baca: baca.value || '',
                sort_field: sortField.value,
                sort_order: sortOrder.value,
            }),
        );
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

/** Kartu ringkasan memakai saringan cakupan dan baca. */
function applyCard(nextCakupan, nextBaca) {
    cakupan.value = nextCakupan;
    baca.value = nextBaca;
    applyFilter();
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

/** Tanggal terbit, atau tanggal dibuat bila kosong. */
function tanggal(row) {
    const value = row.berita_terbit_pada || row.created_at;
    return value ? formatDate(value, 'DM3Y') : '—';
}

/** Tandai sudah dibaca lalu buka halaman baca. */
async function openRow(row) {
    try {
        await module(props.moduleId, 'inbox', 'baca', props.withWorkContext({ berita_id: row.berita_id }));
        if (!row.sudah_dibaca) {
            row.sudah_dibaca = true;
            summary.value.belum_dibaca = Math.max(0, Number(summary.value.belum_dibaca) - 1);
        }
        emit('view', row);
    } catch (e) {
        toast.error(formatUserFacingError(e));
    }
}

/** Tandai semua yang belum dibaca pada saringan yang sedang aktif. */
async function markAll() {
    marking.value = true;
    try {
        const res = await module(
            props.moduleId,
            'inbox',
            'baca_semua',
            props.withWorkContext({
                keyword: appliedKeyword.value,
                jenis: jenis.value || '',
                cakupan: cakupan.value || '',
            }),
        );
        toast.success(res.message || 'Ditandai sudah dibaca.');
        await load();
    } catch (e) {
        toast.error(formatUserFacingError(e));
    } finally {
        marking.value = false;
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
            </div>
            <div class="pl-actions">
                <Button :icon="summaryToggleIcon" :aria-label="summaryToggleLabel" severity="secondary" outlined size="small" @click="toggleSummary" />
                <Button label="Tandai sudah dibaca" icon="pi pi-check" severity="secondary" outlined size="small" :loading="marking" @click="markAll" />
            </div>
        </header>

        <section v-if="showSummary" class="pl-kpis">
            <button type="button" class="pl-kpi" :class="{ 'pl-kpi--on': !cakupan && !baca }" @click="applyCard(null, null)">
                <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-inbox"></i></span>
                <span><small class="pl-kpi-label">Semua</small><strong class="pl-kpi-value">{{ summary.total }}</strong></span>
            </button>
            <button type="button" class="pl-kpi" :class="{ 'pl-kpi--on': baca === 'belum' && !cakupan }" @click="applyCard(null, 'belum')">
                <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-envelope"></i></span>
                <span><small class="pl-kpi-label">Belum dibaca</small><strong class="pl-kpi-value">{{ summary.belum_dibaca }}</strong></span>
            </button>
            <button type="button" class="pl-kpi" :class="{ 'pl-kpi--on': cakupan === 'publik' && !baca }" @click="applyCard('publik', null)">
                <span class="pl-kpi-icon pl-kpi-icon--slate"><i class="pi pi-globe"></i></span>
                <span><small class="pl-kpi-label">Publik</small><strong class="pl-kpi-value">{{ summary.publik }}</strong></span>
            </button>
            <button type="button" class="pl-kpi" :class="{ 'pl-kpi--on': cakupan === 'untuk_anda' && !baca }" @click="applyCard('untuk_anda', null)">
                <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-user"></i></span>
                <span><small class="pl-kpi-label">Untuk Anda</small><strong class="pl-kpi-value">{{ summary.untuk_anda }}</strong></span>
            </button>
        </section>

        <section class="pl-filters">
            <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
                <label for="inbox-jabatan">Jabatan aktif</label>
                <Select
                    id="inbox-jabatan"
                    :model-value="activeUserJabatanId"
                    :options="jabatanSelect"
                    option-label="label"
                    option-value="value"
                    placeholder="Pilih jabatan…"
                    size="small"
                    class="w-full"
                    @update:model-value="emit('jabatan-change', $event)"
                />
            </div>
            <div class="pl-filter">
                <label>Jenis</label>
                <Select v-model="jenis" :options="jenisOptions" option-label="label" option-value="value" placeholder="Semua jenis" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-filter">
                <label>Masuk sebagai</label>
                <Select v-model="cakupan" :options="cakupanOptions" option-label="label" option-value="value" placeholder="Semua" show-clear size="small" class="w-full" @change="applyFilter" />
            </div>
            <div class="pl-filter">
                <label>Status baca</label>
                <Select v-model="baca" :options="bacaOptions" option-label="label" option-value="value" placeholder="Semua" show-clear size="small" class="w-full" @change="applyFilter" />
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
                    class="pl-table"
                    @sort="onSort"
                >
                    <Column header="Judul" field="judul" sortable header-class="in-col-judul" body-class="in-col-judul" style="min-width: 18rem">
                        <template #body="{ data }">
                            <button type="button" class="pl-title-link" :class="{ 'in-unread': !data.sudah_dibaca }" @click="openRow(data)">
                                <span v-if="!data.sudah_dibaca" class="in-dot" aria-hidden="true"></span>
                                <i v-if="data.berita_sematkan" class="pi pi-bookmark" aria-hidden="true"></i>
                                <AppHighlightText :text="data.berita_judul" :keyword="appliedKeyword" />
                            </button>
                            <small v-if="data.berita_ringkasan" class="pl-muted pl-clip">{{ data.berita_ringkasan }}</small>
                            <small class="pl-muted">{{ data.berita_nomor }}<template v-if="data.kategori_nama"> · {{ data.kategori_nama }}</template></small>
                        </template>
                    </Column>
                    <Column header="Jenis" field="jenis" sortable>
                        <template #body="{ data }">{{ jenisLabel(data.berita_jenis) }}</template>
                    </Column>
                    <Column header="Masuk sebagai" style="min-width: 12rem">
                        <template #body="{ data }">
                            <RefStatusTag :sumber="data.sumber" />
                            <small v-if="data.audiens_ringkas" class="pl-muted pl-clip">{{ data.audiens_ringkas }}</small>
                        </template>
                    </Column>
                    <Column header="Tanggal" field="terbit" sortable>
                        <template #body="{ data }">{{ tanggal(data) }}</template>
                    </Column>
                    <Column header="Aksi" style="width: 5rem">
                        <template #body="{ data }">
                            <Button icon="pi pi-eye" text rounded size="small" aria-label="Baca" @click="openRow(data)" />
                        </template>
                    </Column>
                    <template #empty>
                        <p class="pl-empty">Belum ada berita untuk Anda pada saringan ini.</p>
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
