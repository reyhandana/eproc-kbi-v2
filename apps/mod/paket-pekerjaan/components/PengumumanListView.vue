<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import PagerFooter from './PagerFooter.vue';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { PENGUMUMAN_FILTER_OPTIONS, PENGUMUMAN_JENIS_OPTIONS, pengumumanKodeProc, pengumumanStatus, sisaText } from './pekerjaanStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul halaman dari metadata fw_modules. */
  moduleTitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Segmen terakhir breadcrumb. */
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['view', 'apply', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter + paginasi server-side
const { module } = useApi();
const { formatUserFacingError, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris pengumuman halaman ini + total sesuai filter. */
const rows = ref([]);
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter status pengumuman (aktif | berakhir | semua). */
const filterStatus = ref('aktif');
/** Filter jenis: semua | tender | undangan. */
const filterJenis = ref('semua');
/** Ringkasan server: aktif, undangan, sudah apply, segera, berakhir. */
const summary = ref({ aktif: 0, undangan: 0, sudah_apply: 0, segera: 0, berakhir: 0 });
/** Urutan kolom (lazy): kunci whitelist server + arah PrimeVue. */
const sortField = ref(null);
const sortOrder = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Halaman aktif untuk permintaan server. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Opsi rows-per-page (angka). */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar pengumuman sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'pengumuman', 'list', {
      page: currentPage.value,
      limit: limit.value,
      status: filterStatus.value,
      jenis: filterJenis.value,
      keyword: appliedKeyword.value || undefined,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
    });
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

/** Terapkan filter/pencarian dari halaman pertama. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter di kolom cari = terapkan. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Urut kolom (server-side). */
function onSort(event) {
  sortField.value = event.sortField || null;
  sortOrder.value = event.sortOrder || null;
  first.value = 0;
  void loadRows();
}

/** Pindah halaman. */
function goPage(p) {
  first.value = (p - 1) * limit.value;
  void loadRows();
}

/** Ganti jumlah baris per halaman. */
function onRows(n) {
  limit.value = n;
  first.value = 0;
  void loadRows();
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadRows);
defineExpose({ reload: loadRows });
</script>

<template>
  <div class="pp-section">
    <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="pl-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="pl-head">
      <div class="min-w-0">
        <h1 class="pl-title">{{ moduleTitle }}</h1>
      </div>
      <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
        <Button
          :icon="summaryToggleIcon"
          severity="secondary"
          outlined
          size="small"
          :aria-label="summaryToggleLabel"
          :aria-pressed="showSummary"
          @click="toggleSummary"
        />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan pengumuman">
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-megaphone" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Sedang Dibuka</span><strong class="pl-kpi-value">{{ summary.aktif }}</strong></div></article>
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--purple"><i class="pi pi-envelope" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Undangan</span><strong class="pl-kpi-value">{{ summary.undangan }}</strong></div></article>
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Segera Berakhir</span><strong class="pl-kpi-value">{{ summary.segera }}</strong></div></article>
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-lock" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Sudah Berakhir</span><strong class="pl-kpi-value">{{ summary.berakhir }}</strong></div></article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="pp-f-jenis">Jenis</label>
        <Select id="pp-f-jenis" v-model="filterJenis" :options="PENGUMUMAN_JENIS_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pp-f-status">Status</label>
        <Select id="pp-f-status" v-model="filterStatus" :options="PENGUMUMAN_FILTER_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari judul, nomor, atau metode..." aria-label="Cari pengumuman paket" @keydown="onSearchKeydown" />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword"><i class="pi pi-times" aria-hidden="true"></i></button>
      </div>
    </section>

    <!-- ── Tabel ── -->
    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable :value="rows" :loading="loading" data-key="paket_id" lazy removable-sort :sort-field="sortField" :sort-order="sortOrder" class="pl-table" scrollable
          scroll-height="flex"
          @sort="onSort"
      >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Belum ada tender atau undangan pengadaan yang sesuai untuk Anda.</p>
            </div>
          </template>
          <Column field="judul" header="Pengumuman" sortable style="min-width: 17rem">
            <template #body="{ data }">
              <div class="pp-pengumuman-cell">
                <span v-if="data.diundang" class="pp-badge-undangan" title="Anda diundang mengikuti pengadaan ini">
                  <i class="pi pi-envelope" aria-hidden="true"></i>Undangan
                </span>
                <button type="button" class="pl-link" @click="emit('view', data)">
                  <RefHighlightText :text="data.judul" :keyword="appliedKeyword" />
                </button>
                <span v-if="pengumumanKodeProc(data)" class="pp-pengumuman-kode">
                  <RefHighlightText :text="pengumumanKodeProc(data)" :keyword="appliedKeyword" />
                </span>
              </div>
            </template>
          </Column>
          <Column header="Metode" style="min-width: 9rem">
            <template #body="{ data }"><RefHighlightText :text="data.metode_nama || '—'" :keyword="appliedKeyword" /></template>
          </Column>
          <Column field="batas_akhir" header="Periode" sortable style="min-width: 13rem">
            <template #body="{ data }">
              {{ data.mulai ? formatDate(data.mulai, 'DM3Y') : '…' }} – {{ data.batas_akhir ? formatDate(data.batas_akhir, 'DM3Y') : '…' }}
              <span class="pp-sisa" :class="{ 'pp-sisa--segera': data.segera }">{{ sisaText(data) }}</span>
            </template>
          </Column>
          <Column header="Status" style="min-width: 10rem">
            <template #body="{ data }">
              <RefStatusTag v-bind="pengumumanStatus(data)" />
              <span v-if="!data.bisa_apply && !data.sudah_apply && data.alasan" class="pp-alasan">{{ data.alasan }}</span>
            </template>
          </Column>
          <Column header="Aksi" style="width: 10rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat pengumuman" @click="emit('view', data)"><i class="pi pi-eye" aria-hidden="true"></i></button>
                <Button v-if="data.bisa_apply" label="Apply" icon="pi pi-send" size="small" @click="emit('apply', data)" />
              </div>
            </template>
          </Column>
        </DataTable>
      </div>
      <PagerFooter :first="first" :limit="limit" :total="total" :rows-options="rowsOptions" noun="pengumuman" @page="goPage" @rows="onRows" />
    </section>
  </div>
</template>
