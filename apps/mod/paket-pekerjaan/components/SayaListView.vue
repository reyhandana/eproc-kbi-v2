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
import { SAYA_FILTER_OPTIONS, SAYA_STATUS, SUMBER_LABEL } from './pekerjaanStatus.js';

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
const emit = defineEmits(['view', 'ikuti', 'error']);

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
/** Baris Paket Saya halaman ini + total sesuai filter. */
const rows = ref([]);
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter status keikutsertaan ('' = semua). */
const filterStatus = ref('');
/** Ringkasan server. */
const summary = ref({ total: 0, diundang: 0, mengikuti: 0, menang: 0 });
/** Urutan kolom (lazy). */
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
/** Muat daftar paket yang diikuti. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'saya', 'list', {
      page: currentPage.value,
      limit: limit.value,
      status: filterStatus.value || undefined,
      keyword: appliedKeyword.value || undefined,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === 1 ? 'asc' : sortField.value ? 'desc' : undefined,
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
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan paket saya">
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-briefcase" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Total Paket</span><strong class="pl-kpi-value">{{ summary.total }}</strong></div></article>
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-envelope" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Diundang</span><strong class="pl-kpi-value">{{ summary.diundang }}</strong></div></article>
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-spinner" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Sedang Diikuti</span><strong class="pl-kpi-value">{{ summary.mengikuti }}</strong></div></article>
      <article class="pl-kpi"><span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-trophy" aria-hidden="true"></i></span><div><span class="pl-kpi-label">Pemenang</span><strong class="pl-kpi-value">{{ summary.menang }}</strong></div></article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="pp-s-status">Status</label>
        <Select id="pp-s-status" v-model="filterStatus" :options="SAYA_FILTER_OPTIONS" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari judul atau metode..." aria-label="Cari paket yang saya ikuti" @keydown="onSearchKeydown" />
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
              <p>Anda belum mengikuti atau diundang pada paket mana pun.</p>
            </div>
          </template>
          <Column field="judul" header="Paket" sortable style="min-width: 16rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)"><RefHighlightText :text="data.paket_judul" :keyword="appliedKeyword" /></button>
              <span class="pl-sub"><RefHighlightText :text="data.metode_nama || '—'" :keyword="appliedKeyword" /></span>
            </template>
          </Column>
          <Column header="Sumber" style="min-width: 8rem">
            <template #body="{ data }"><RefStatusTag :label="SUMBER_LABEL[data.sumber] || data.sumber" :tone="data.sumber === 'apply' ? 'active' : 'info'" /></template>
          </Column>
          <Column header="Tahap Berjalan" style="min-width: 11rem">
            <template #body="{ data }">{{ data.tahap_berjalan || '—' }}</template>
          </Column>
          <Column field="apply_pada" header="Tanggal" sortable style="min-width: 9rem">
            <template #body="{ data }">{{ data.apply_pada ? formatDate(data.apply_pada, 'DM3Y') : '—' }}</template>
          </Column>
          <Column header="Status" style="min-width: 10rem">
            <template #body="{ data }"><RefStatusTag v-bind="SAYA_STATUS[data.status] || {}" /></template>
          </Column>
          <Column header="Aksi" style="width: 11rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <Button label="Ikuti Tahapan" icon="pi pi-sitemap" size="small" outlined @click="emit('ikuti', data)" />
              </div>
            </template>
          </Column>
        </DataTable>
      </div>
      <PagerFooter :first="first" :limit="limit" :total="total" :rows-options="rowsOptions" noun="paket" @page="goPage" @rows="onRows" />
    </section>
  </div>
</template>
