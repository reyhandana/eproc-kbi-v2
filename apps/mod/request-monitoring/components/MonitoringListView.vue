<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import { useRequestWorkContext } from '@/composables/useRequestWorkContext';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { STATUS_ORDER, statusLabel } from './requestStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul halaman dari metadata fw_modules. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul halaman. */
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['view', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + formatter + paginasi
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatDate, formatRupiah } = useUtils();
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
/** Total PR sesuai filter status. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan. */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter tahun, unit pengusul, status ('' = semua berjalan). */
const filterTahun = ref('');
const filterUnit = ref('');
const filterStatus = ref('');
/** Ringkasan server: jumlah per status, opsi filter, total nilai. */
const statusCounts = ref({});
const totalHps = ref(0);
const tahunList = ref([]);
const unitList = ref([]);
/** Urutan kolom (lazy). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Opsi Select tahun. */
const tahunOptions = computed(() => {
  const set = new Set(tahunList.value);
  if (filterTahun.value) set.add(Number(filterTahun.value));
  return [
    { label: 'Semua Tahun', value: '' },
    ...[...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t })),
  ];
});
/** Opsi unit pengusul. */
const unitSelect = computed(() => [
  { label: 'Semua Unit', value: '' },
  ...unitList.value.map((u) => ({ label: u.organisasi_nama, value: u.organisasi_id })),
]);
/** Opsi status berjalan. */
const statusSelect = computed(() => [
  { label: 'Semua Status', value: '' },
  ...STATUS_ORDER.map((s) => ({ label: statusLabel(s), value: s })),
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
    void loadRows();
  },
});

/** Kartu: total berjalan (tanpa filter status). */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
/** Masih dalam persetujuan. */
const jumlahPersetujuan = computed(
  () => Number(statusCounts.value.pending ?? 0) + Number(statusCounts.value.dikirim ?? 0),
);
/** Sudah disetujui. */
const jumlahDisetujui = computed(() => Number(statusCounts.value.disetujui ?? 0));
/** Nilai HPS ringkas. */
const nilaiHpsText = computed(() => formatRupiah(Number(totalHps.value) || 0));

/** Halaman aktif dan jendela nomor. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris yang tampil. */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
/** Nomor urut lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Tanggal pengajuan singkat. */
function tanggalText(row) {
  const t = row.request_tanggal || row.created_at;
  return t ? formatDate(t, 'DM3Y') : '—';
}

/** Nilai HPS satu baris. */
function hpsText(row) {
  return row.request_hps == null || row.request_hps === '' ? '—' : formatRupiah(Number(row.request_hps));
}

/** Parameter filter ke server. */
function filterParams() {
  return withWorkContext({
    tahun: filterTahun.value || undefined,
    organisasi_id: filterUnit.value || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar PR berjalan. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!workContextReady.value) {
    rows.value = [];
    total.value = 0;
    return;
  }
  if (!can('monitor_list')) {
    rows.value = [];
    total.value = 0;
    emit('error', 'Anda tidak memiliki akses untuk melihat daftar ini.');
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'monitor', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    totalHps.value = Number(res.summary?.total_hps ?? 0);
    tahunList.value = res.summary?.tahun_options ?? [];
    unitList.value = res.summary?.unit_options ?? [];
    emit('error', '');
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dari halaman pertama. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter di kolom cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Urut kolom di server. */
function onSort(event) {
  sortField.value = event.sortField || null;
  sortOrder.value = event.sortOrder || null;
  first.value = 0;
  void loadRows();
}

/** Pindah halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti jumlah baris per halaman. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Buka menu ekspor. */
function toggleExport(event) {
  exportMenuRef.value?.toggle(event);
}

/** Ekspor CSV sesuai filter aktif. */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'monitor', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Nomor', 'Judul', 'Unit Pengusul', 'Pemohon', 'Kategori', 'Metode', 'Tanggal', 'Nilai', 'Status'];
    const lines = data.map((r) =>
      [
        r.request_nomor,
        r.request_judul,
        r.unit_nama,
        r.pemohon_nama,
        r.request_kategori || r.jenis_pengadaan_nama,
        r.metode_nama,
        (r.request_tanggal || r.created_at) ? String(r.request_tanggal || r.created_at).slice(0, 10) : '',
        r.request_hps ?? '',
        statusLabel(r.request_status),
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`\uFEFF${[head.map(esc).join(','), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `monitoring-pr-${filterTahun.value || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} Purchase Request diekspor.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Muat jabatan lalu daftar monitoring. */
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
  <div class="pl-page">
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
        <Button severity="secondary" outlined size="small" class="pl-export" :loading="exporting" aria-haspopup="true" @click="toggleExport">
          <template #default>
            <i class="pi pi-download" aria-hidden="true"></i>
            <span>Export</span>
            <i class="pi pi-angle-down" aria-hidden="true"></i>
          </template>
        </Button>
        <Menu ref="exportMenuRef" :model="exportItems" popup />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Sedang Berjalan</span>
          <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Proses Persetujuan</span>
          <strong class="pl-kpi-value">{{ jumlahPersetujuan }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Disetujui</span>
          <strong class="pl-kpi-value">{{ jumlahDisetujui }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-wallet" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Nilai</span>
          <strong class="pl-kpi-value pl-kpi-money">{{ nilaiHpsText }}</strong>
        </div>
      </article>
    </section>

    <section class="pl-filters">
      <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
        <label for="rm-f-jabatan">Jabatan aktif</label>
        <Select
          id="rm-f-jabatan"
          v-model="jabatanFilter"
          :options="jabatanSelect"
          option-label="label"
          option-value="value"
          filter
          size="small"
          placeholder="Pilih jabatan aktif"
          class="w-full"
        />
      </div>
      <div class="pl-filter">
        <label for="rm-f-tahun">Tahun</label>
        <Select id="rm-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" placeholder="Semua Tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter pl-filter--unit">
        <label for="rm-f-unit">Unit Pengusul</label>
        <Select id="rm-f-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Unit" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="rm-f-status">Status</label>
        <Select id="rm-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari judul, nomor, unit, atau pemohon..."
          aria-label="Cari judul, nomor, unit, atau pemohon"
          @keydown="onSearchKeydown"
        />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable
          :value="rows"
          :loading="loading"
          data-key="request_id"
          lazy
          removable-sort
          :sort-field="sortField"
          :sort-order="sortOrder"
          class="pl-table"
          @sort="onSort"
        >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Belum ada Purchase Request yang sedang berjalan untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="judul" header="Purchase Request" sortable style="min-width: 15rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)">
                <RefHighlightText :text="data.request_judul" :keyword="appliedKeyword" />
              </button>
              <span v-if="data.request_nomor" class="pl-sub">
                <RefHighlightText :text="data.request_nomor" :keyword="appliedKeyword" />
              </span>
            </template>
          </Column>
          <Column field="unit" header="Unit Pengusul" sortable style="min-width: 11rem">
            <template #body="{ data }">
              <RefHighlightText :text="data.unit_nama || '—'" :keyword="appliedKeyword" />
              <span v-if="data.pemohon_nama" class="pl-sub">
                <RefHighlightText :text="data.pemohon_nama" :keyword="appliedKeyword" />
              </span>
            </template>
          </Column>
          <Column field="jenis" header="Kategori & Metode" sortable style="min-width: 11rem">
            <template #body="{ data }">
              {{ data.request_kategori || data.jenis_pengadaan_nama || '—' }}
              <span class="pl-sub">{{ data.metode_nama || '—' }}</span>
            </template>
          </Column>
          <Column field="tanggal" header="Tanggal" sortable style="min-width: 8rem">
            <template #body="{ data }">{{ tanggalText(data) }}</template>
          </Column>
          <Column field="hps" header="Nilai" sortable style="min-width: 9rem" header-class="text-right" body-class="text-right">
            <template #body="{ data }"><span class="pl-money">{{ hpsText(data) }}</span></template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }"><RefStatusTag :status="data.request_status" /></template>
          </Column>
          <Column header="Aksi" style="width: 4.5rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail Purchase Request" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
              </div>
            </template>
          </Column>
        </DataTable>
      </div>

      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> request</span>
        </div>
        <nav class="pl-pager-right" aria-label="Navigasi halaman">
          <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Halaman sebelumnya" @click="goPage(currentPage - 1)">
            <i class="pi pi-angle-left" aria-hidden="true"></i>
          </button>
          <button
            v-for="p in pageNumbers"
            :key="p"
            type="button"
            class="pl-page-btn"
            :class="{ 'pl-page-btn--on': p === currentPage }"
            :aria-current="p === currentPage ? 'page' : undefined"
            @click="goPage(p)"
          >
            {{ p }}
          </button>
          <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Halaman berikutnya" @click="goPage(currentPage + 1)">
            <i class="pi pi-angle-right" aria-hidden="true"></i>
          </button>
        </nav>
      </footer>
    </section>
  </div>
</template>
