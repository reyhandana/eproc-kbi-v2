<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import { useRequestWorkContext } from '@/composables/useRequestWorkContext';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import ProgressBar from 'primevue/progressbar';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import {
  INBOX_STATUS_ORDER,
  canSelectRow,
  inboxStatusLabel,
  prioritasLabel,
  prioritasTone,
} from './inboxStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul halaman dari metadata fw_modules (name). */
  moduleTitle: { type: String, default: '' },
  /** Subjudul halaman (description). */
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Boleh buka form Buat Paket (RBAC procurement-paket-edit). */
  canCreateDraft: { type: Boolean, default: false },
  /** Boleh tandai PR siap dikonsolidasi (RBAC inbox_mark_ready). */
  canMark: { type: Boolean, default: false },
});
const emit = defineEmits(['view', 'mark-ready', 'create-draft', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Konteks jabatan aktif (scope list). */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextReady,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useRequestWorkContext(props.moduleId);

// ============================================================
// STATE
// ============================================================
/** Baris PR halaman ini. */
const rows = ref([]);
/** Total sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword diterapkan. */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter unit / prioritas / status inbox. */
const filterUnit = ref('');
const filterPrioritas = ref('');
/** Filter status inbox ('semua' = tanpa filter). */
const filterStatus = ref('semua');
/** Ringkasan server. */
const summary = ref({
  total_disetujui: 0,
  status_counts: {},
  unit_options: [],
  prioritas_options: [],
});
/** Urutan kolom lazy. */
const sortField = ref(null);
const sortOrder = ref(null);
/** Baris terpilih (hanya siap dikonsolidasi). */
const selected = ref([]);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Hitungan kartu. */
const counts = computed(() => summary.value.status_counts ?? {});
const jumlahTotal = computed(() => Number(summary.value.total_disetujui ?? 0));
const jumlahMenunggu = computed(() => Number(counts.value.menunggu_review ?? 0));
const jumlahSiap = computed(() => Number(counts.value.siap_dikonsolidasi ?? 0));
const jumlahDiproses = computed(() => Number(counts.value.diproses ?? 0));

/** Opsi filter. */
const unitSelect = computed(() => [
  { label: 'Semua Unit', value: '' },
  ...(summary.value.unit_options ?? []).map((u) => ({
    label: u.organisasi_nama || u.organisasi_id,
    value: u.organisasi_id,
  })),
]);
const prioritasSelect = computed(() => [
  { label: 'Semua Prioritas', value: '' },
  ...(summary.value.prioritas_options ?? []).map((p) => ({
    label: prioritasLabel(p),
    value: p,
  })),
]);
/** Tab status (SelectButton). */
const statusTabs = computed(() => [
  { label: 'Semua', value: 'semua' },
  ...INBOX_STATUS_ORDER.map((s) => ({ label: inboxStatusLabel(s), value: s })),
]);
/** Opsi Select jabatan aktif (multi penempatan). */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** v-model jabatan + reload list saat ganti penempatan. */
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    filterUnit.value = '';
    first.value = 0;
    selected.value = [];
    void loadRows();
  },
});

/** Paginasi. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Jumlah item terpilih. */
const selectedCount = computed(() => selected.value.length);
/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
/** Tanggal singkat. */
function tanggalText(row) {
  const t = row.request_tanggal || row.created_at;
  return t ? formatDate(t, 'DM3Y') : '—';
}

/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Persen progres alokasi (0–100). */
function progressPct(row) {
  const t = Number(row.qty_total ?? 0);
  const a = Number(row.qty_dialokasi ?? 0);
  if (!t || t <= 0) return 0;
  return Math.min(100, Math.round((a / t) * 100));
}

/** Teks progres unit. */
function progressText(row) {
  return `${Number(row.qty_dialokasi ?? 0)} / ${Number(row.qty_total ?? 0)} unit`;
}

/** Parameter filter ke server. */
function filterParams() {
  return withWorkContext({
    organisasi_id: filterUnit.value || undefined,
    prioritas: filterPrioritas.value || undefined,
    inbox_status: filterStatus.value === 'semua' ? undefined : filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  });
}

/** Sinkronkan selected: buang baris yang tidak selectable / hilang dari halaman. */
watch([rows, selected], () => {
  const ids = new Set(rows.value.filter((r) => canSelectRow(r.inbox_status)).map((r) => r.request_id));
  const next = selected.value.filter((r) => ids.has(r.request_id));
  if (next.length !== selected.value.length) {
    selected.value = next;
  }
});

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar PR masuk. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!workContextReady.value) {
    rows.value = [];
    total.value = 0;
    return;
  }
  if (!can('inbox_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'inbox', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    if (res.summary) summary.value = res.summary;
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dari awal halaman. */
function applyFilters() {
  first.value = 0;
  selected.value = [];
  void loadRows();
}

/** Enter pada kotak cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Hapus kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Sort lazy DataTable. */
function onSort(e) {
  sortField.value = e.sortField || null;
  sortOrder.value = e.sortOrder ?? null;
  first.value = 0;
  void loadRows();
}

/** Ganti halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti rows per page. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Toggle ekspor. */
function toggleExport(event) {
  exportMenuRef.value?.toggle(event);
}

/** Ekspor CSV filter aktif. */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'inbox', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Nomor', 'Tanggal', 'Unit', 'Judul', 'Prioritas', 'Estimasi', 'Progres', 'Status'];
    const lines = data.map((r) =>
      [
        r.request_nomor,
        (r.request_tanggal || r.created_at) ? String(r.request_tanggal || r.created_at).slice(0, 10) : '',
        r.unit_nama,
        r.request_judul,
        prioritasLabel(r.request_prioritas),
        r.request_hps,
        progressText(r),
        inboxStatusLabel(r.inbox_status),
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`\ufeff${[head.map(esc).join(','), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pr-masuk.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} PR diekspor.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

/** Batalkan pilihan. */
function clearSelection() {
  selected.value = [];
}

/** Buat paket dari pilihan (multi). */
function createDraft() {
  if (!selected.value.length) {
    toast.info('Pilih minimal satu PR yang siap dikonsolidasi.');
    return;
  }
  emit('create-draft', selected.value);
}

/** Buat paket dari satu baris (siap dikonsolidasi). */
function createDraftFromRow(row) {
  if (!props.canCreateDraft) {
    toast.error('Anda tidak memiliki akses untuk membuat paket pengadaan.');
    return;
  }
  if (!canSelectRow(row?.inbox_status)) {
    toast.info('PR harus berstatus siap dikonsolidasi sebelum dibuat paket.');
    return;
  }
  emit('create-draft', [row]);
}

/** Tandai siap dikonsolidasi dari baris menunggu review. */
function markReadyFromRow(row) {
  if (!props.canMark) {
    toast.error('Anda tidak memiliki akses untuk menandai PR siap dikonsolidasi.');
    return;
  }
  if (String(row?.inbox_status ?? '') !== 'menunggu_review') {
    toast.info('Hanya PR menunggu review yang dapat ditandai siap.');
    return;
  }
  emit('mark-ready', row);
}

/** Apakah baris boleh dicentang (siap dikonsolidasi). */
function isRowSelectable(event) {
  return canSelectRow(event?.data?.inbox_status);
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Muat jabatan lalu daftar inbox. */
async function initList() {
  const ok = await loadJabatanOptions();
  if (!ok) {
    emit('error', workContextError.value || 'Penempatan jabatan belum siap.');
    return;
  }
  emit('error', '');
  await loadRows();
}

onMounted(() => {
  void initList();
});

defineExpose({ reload: loadRows, withWorkContext, workContextReady });
</script>

<template>
  <div class="pl-page ri-page" :class="{ 'ri-page--sticky': selectedCount > 0 }">
    <!-- ── Breadcrumb ── -->
    <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="pl-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <!-- ── Judul ── -->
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
        <Button severity="secondary" outlined size="small" class="pl-export" :loading="exporting" aria-haspopup="true" @click="toggleExport">
          <template #default>
            <i class="pi pi-download" aria-hidden="true"></i>
            <span>Ekspor</span>
            <i class="pi pi-angle-down" aria-hidden="true"></i>
          </template>
        </Button>
        <Menu ref="exportMenuRef" :model="exportItems" popup />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <!-- ── KPI (toggle Show Summary) ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-inbox" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total PR Disetujui Unit</span>
          <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
          <span class="ri-kpi-hint">Menunggu / sedang ditangani</span>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Menunggu Review</span>
          <strong class="pl-kpi-value">{{ jumlahMenunggu }}</strong>
          <span class="ri-kpi-hint">Perlu tindakan pengadaan</span>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Siap Dikonsolidasi</span>
          <strong class="pl-kpi-value">{{ jumlahSiap }}</strong>
          <span class="ri-kpi-hint">Sudah diverifikasi</span>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-sync" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Sedang Diproses</span>
          <strong class="pl-kpi-value">{{ jumlahDiproses }}</strong>
          <span class="ri-kpi-hint">Sudah dialokasikan ke REQ</span>
        </div>
      </article>
    </section>

    <!-- ── Kartu daftar ── -->
    <section class="pl-table-card ri-list-card">
      <div class="ri-toolbar">
        <Select
          v-if="needsJabatanPicker"
          v-model="jabatanFilter"
          :options="jabatanSelect"
          option-label="label"
          option-value="value"
          filter
          size="small"
          placeholder="Jabatan aktif"
          class="ri-filter-select ri-filter-jabatan"
          aria-label="Jabatan aktif"
        />
        <div class="pl-search ri-search">
          <i class="pi pi-search" aria-hidden="true"></i>
          <input
            v-model="keyword"
            type="text"
            placeholder="Cari nomor PR, barang, atau unit..."
            aria-label="Cari nomor PR, barang, atau unit"
            @keydown="onSearchKeydown"
          />
          <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
            <i class="pi pi-times" aria-hidden="true"></i>
          </button>
        </div>
        <Select
          v-model="filterUnit"
          :options="unitSelect"
          option-label="label"
          option-value="value"
          size="small"
          placeholder="Semua Unit"
          class="ri-filter-select"
          @change="applyFilters"
        />
        <Select
          v-model="filterPrioritas"
          :options="prioritasSelect"
          option-label="label"
          option-value="value"
          size="small"
          placeholder="Semua Prioritas"
          class="ri-filter-select"
          @change="applyFilters"
        />
        <SelectButton
          v-model="filterStatus"
          :options="statusTabs"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          class="ri-status-tabs"
          @change="applyFilters"
        />
      </div>

      <div class="pl-table-scroll">
        <DataTable
          v-model:selection="selected"
          :value="rows"
          :loading="loading"
          data-key="request_id"
          lazy
          removable-sort
          :sort-field="sortField"
          :sort-order="sortOrder"
          :is-data-selectable="isRowSelectable"
          class="pl-table"
          scrollable
          scroll-height="flex"
          @sort="onSort"
      >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Belum ada PR disetujui untuk filter ini.</p>
            </div>
          </template>
          <Column selection-mode="multiple" header="" header-style="width: 3.5rem" aria-label="Pilih baris" />
          <Column field="nomor" header="Nomor PR / Tanggal" sortable style="min-width: 11.5rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)">
                <RefHighlightText :text="data.request_nomor || '—'" :keyword="appliedKeyword" />
              </button>
              <span class="pl-sub">{{ tanggalText(data) }}</span>
            </template>
          </Column>
          <Column field="unit" header="Unit Pemohon" sortable style="min-width: 8rem">
            <template #body="{ data }">
              <RefHighlightText :text="data.unit_nama || '—'" :keyword="appliedKeyword" />
            </template>
          </Column>
          <Column field="judul" header="Kebutuhan" sortable style="min-width: 14rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)">
                <RefHighlightText :text="data.request_judul" :keyword="appliedKeyword" />
              </button>
              <span class="pl-sub">{{ data.jenis_barang || 0 }} jenis barang</span>
            </template>
          </Column>
          <Column field="prioritas" header="Prioritas" sortable style="min-width: 7rem">
            <template #body="{ data }">
              <span class="drc-status-tag" :class="`drc-status-tag--${prioritasTone(data.request_prioritas)}`">
                {{ prioritasLabel(data.request_prioritas) }}
              </span>
            </template>
          </Column>
          <Column field="estimasi" header="Estimasi" sortable style="min-width: 8rem">
            <template #body="{ data }">
              <strong>{{ money(data.request_hps) }}</strong>
            </template>
          </Column>
          <Column header="Progres Item" style="min-width: 9rem">
            <template #body="{ data }">
              <span class="ri-progress-label">{{ progressText(data) }}</span>
              <ProgressBar :value="progressPct(data)" :show-value="false" class="ri-progress" />
            </template>
          </Column>
          <Column field="status" header="Status" style="min-width: 10rem">
            <template #body="{ data }">
              <RefStatusTag :status="data.inbox_status" />
            </template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Lihat detail PR"
                  title="Detail"
                  @click="emit('view', data)"
                >
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canMark && data.inbox_status === 'menunggu_review'"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Tandai siap dikonsolidasi"
                  title="Tandai siap"
                  @click="markReadyFromRow(data)"
                >
                  <i class="pi pi-check-circle" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canCreateDraft && canSelectRow(data.inbox_status)"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Buat paket dari PR ini"
                  title="Buat Paket"
                  @click="createDraftFromRow(data)"
                >
                  <i class="pi pi-box" aria-hidden="true"></i>
                </button>
              </div>
            </template>
          </Column>
        </DataTable>
      </div>

      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select
            v-model="limit"
            :options="rowsOptions"
            size="small"
            class="pl-pager-select"
            @change="onRowsChange"
          />
          <span><strong>{{ rangeText }}</strong> dari {{ total }}</span>
        </div>
        <div class="pl-pager-right">
          <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="goPage(currentPage - 1)">‹</button>
          <button
            v-for="n in pageNumbers"
            :key="n"
            type="button"
            class="pl-page-btn"
            :class="{ 'pl-page-btn--on': n === currentPage }"
            @click="goPage(n)"
          >
            {{ n }}
          </button>
          <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="goPage(currentPage + 1)">›</button>
        </div>
      </footer>
    </section>

    <!-- ── Sticky footer: hanya saat ada pilihan ── -->
    <div v-if="selectedCount > 0" class="ri-sticky" role="region" aria-label="Aksi buat paket">
      <div class="ri-sticky-left">
        <strong>{{ selectedCount }} PR dipilih.</strong>
        <span>Hanya PR siap dikonsolidasi yang dapat dipilih.</span>
      </div>
      <div class="ri-sticky-actions">
        <Button label="Batalkan" severity="secondary" outlined size="small" @click="clearSelection" />
        <Button
          v-if="canCreateDraft"
          label="Buat Paket"
          icon="pi pi-box"
          size="small"
          @click="createDraft"
        />
      </div>
    </div>
  </div>
</template>
