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
  /** Grup menu breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['view-pr', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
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
/** Baris item halaman ini. */
const rows = ref([]);
/** Total baris sesuai filter. */
const total = ref(0);
/** Loading. */
const loading = ref(false);
/** Cari. */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter. */
const filterTahun = ref('');
const filterUnit = ref('');
const filterJenis = ref('');
/** Ringkasan server. */
const summary = ref({
  total_items: 0,
  total_pr: 0,
  total_nilai: 0,
  lumpsum_count: 0,
  rincian_count: 0,
  status_counts: {},
  tahun_options: [],
  unit_options: [],
});
/** Sort lazy. */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu ekspor. */
const exportMenuRef = ref(null);
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
const jumlahItem = computed(() => Number(summary.value.total_items ?? 0));
const jumlahPr = computed(() => Number(summary.value.total_pr ?? 0));
const jumlahLumpsum = computed(() => Number(summary.value.lumpsum_count ?? 0));
const jumlahRincian = computed(() => Number(summary.value.rincian_count ?? 0));
const totalNilaiText = computed(() => formatRupiah(Number(summary.value.total_nilai ?? 0)));

const tahunOptions = computed(() => [
  { label: 'Semua Tahun', value: '' },
  ...(summary.value.tahun_options ?? []).map((t) => ({ label: String(t), value: t })),
]);
const unitSelect = computed(() => [
  { label: 'Semua Unit', value: '' },
  ...(summary.value.unit_options ?? []).map((u) => ({
    label: u.organisasi_nama || u.organisasi_id,
    value: u.organisasi_id,
  })),
]);
const jenisSelect = [
  { label: 'Semua Jenis', value: '' },
  { label: 'Lumpsum', value: 'lumpsum' },
  { label: 'Rincian', value: 'rincian' },
];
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
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
/** Tanggal singkat. */
function tanggalText(row) {
  const t = row.request_tanggal || row.created_at;
  return t ? formatDate(t, 'DM3Y') : '—';
}

/** Rupiah. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Qty tampilan. */
function qtyText(row) {
  const q = row.request_lingkup_item_qty;
  if (q == null || q === '') return '—';
  return Number(q);
}

/** Nomor urut baris (lintas halaman). */
function rowNo(index) {
  return first.value + index + 1;
}

/** Parameter filter. */
function filterParams() {
  return withWorkContext({
    tahun: filterTahun.value || undefined,
    organisasi_id: filterUnit.value || undefined,
    jenis_kontrak: filterJenis.value || undefined,
    keyword: appliedKeyword.value || undefined,
  });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar item. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!workContextReady.value) {
    rows.value = [];
    total.value = 0;
    return;
  }
  if (!can('summary_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'summary', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    if (res.summary) summary.value = res.summary;
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Enter cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Hapus keyword. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Sort. */
function onSort(e) {
  sortField.value = e.sortField || null;
  sortOrder.value = e.sortOrder ?? null;
  first.value = 0;
  void loadRows();
}

/** Halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Rows per page. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Toggle ekspor. */
function toggleExport(event) {
  exportMenuRef.value?.toggle(event);
}

/** Ekspor CSV. */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'summary', 'list', { page: 1, limit: 2000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = [
      'No',
      'Item',
      'Spesifikasi',
      'Qty',
      'Satuan',
      'Harga Satuan',
      'Subtotal',
      'Jenis',
      'Nomor PR',
      'Judul PR',
      'Tanggal',
      'Unit',
    ];
    const lines = data.map((r, i) =>
      [
        i + 1,
        r.request_lingkup_item_nama,
        r.request_lingkup_item_spesifikasi,
        r.request_lingkup_item_qty,
        r.request_lingkup_item_satuan,
        r.request_lingkup_item_harga_satuan,
        r.request_lingkup_item_subtotal,
        r.jenis_baris_label,
        r.request_nomor,
        r.request_judul,
        (r.request_tanggal || r.created_at) ? String(r.request_tanggal || r.created_at).slice(0, 10) : '',
        r.unit_nama,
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
    a.download = 'summary-kebutuhan.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} baris diekspor.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

/** Muat jabatan lalu daftar summary. */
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
            <span>Ekspor</span>
            <i class="pi pi-angle-down" aria-hidden="true"></i>
          </template>
        </Button>
        <Menu ref="exportMenuRef" :model="exportItems" popup />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Baris Kebutuhan</span>
          <strong class="pl-kpi-value">{{ jumlahItem }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-file" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Jumlah PR</span>
          <strong class="pl-kpi-value">{{ jumlahPr }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-box" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Lumpsum</span>
          <strong class="pl-kpi-value">{{ jumlahLumpsum }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-shopping-cart" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Rincian</span>
          <strong class="pl-kpi-value">{{ jumlahRincian }}</strong>
          <span class="ri-kpi-hint">{{ totalNilaiText }}</span>
        </div>
      </article>
    </section>

    <section class="pl-filters">
      <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
        <label for="rs-f-jabatan">Jabatan aktif</label>
        <Select
          id="rs-f-jabatan"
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
        <label for="rs-tahun">Tahun</label>
        <Select id="rs-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" placeholder="Semua Tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="rs-unit">Unit</label>
        <Select id="rs-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Unit" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="rs-jenis">Jenis</label>
        <Select id="rs-jenis" v-model="filterJenis" :options="jenisSelect" option-label="label" option-value="value" size="small" placeholder="Semua Jenis" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari nomor PR, item, atau unit..."
          aria-label="Cari nomor PR, item, atau unit"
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
          data-key="request_lingkup_item_id"
          lazy
          removable-sort
          size="small"
          show-gridlines
          scrollable
          scroll-height="flex"
          :sort-field="sortField"
          :sort-order="sortOrder"
          class="pl-table pl-table--sheet"
          @sort="onSort"
      >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Belum ada baris kebutuhan untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3rem">
            <template #body="{ index }">
              <span class="pl-cell--num">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="item" header="Item" sortable style="min-width: 12rem">
            <template #body="{ data }">{{ data.request_lingkup_item_nama || '—' }}</template>
          </Column>
          <Column header="Spesifikasi" style="min-width: 10rem">
            <template #body="{ data }">{{ data.request_lingkup_item_spesifikasi || '—' }}</template>
          </Column>
          <Column field="qty" header="Qty" sortable style="width: 4.5rem">
            <template #body="{ data }">
              <span class="pl-cell--num">{{ qtyText(data) }}</span>
            </template>
          </Column>
          <Column header="Satuan" style="width: 4.5rem">
            <template #body="{ data }">{{ data.request_lingkup_item_satuan || '—' }}</template>
          </Column>
          <Column field="harga" header="Harga Satuan" sortable style="min-width: 7.5rem">
            <template #body="{ data }">
              <span class="pl-cell--num">{{ money(data.request_lingkup_item_harga_satuan) }}</span>
            </template>
          </Column>
          <Column field="subtotal" header="Subtotal" sortable style="min-width: 7.5rem">
            <template #body="{ data }">
              <span class="pl-cell--num">{{ money(data.request_lingkup_item_subtotal) }}</span>
            </template>
          </Column>
          <Column header="Jenis" style="min-width: 5.5rem">
            <template #body="{ data }">{{ data.jenis_baris_label || '—' }}</template>
          </Column>
          <Column field="nomor" header="Nomor PR" sortable style="min-width: 8.5rem">
            <template #body="{ data }">
              <button type="button" class="pl-cell pl-cell-btn" @click="emit('view-pr', data)">
                {{ data.request_nomor || '—' }}
              </button>
            </template>
          </Column>
          <Column field="judul" header="Judul PR" sortable style="min-width: 12rem">
            <template #body="{ data }">
              <button type="button" class="pl-cell pl-cell-btn" @click="emit('view-pr', data)">
                {{ data.request_judul || '—' }}
              </button>
            </template>
          </Column>
          <Column field="tanggal" header="Tanggal" sortable style="min-width: 6.5rem">
            <template #body="{ data }">{{ tanggalText(data) }}</template>
          </Column>
          <Column field="unit" header="Unit" sortable style="min-width: 8rem">
            <template #body="{ data }">{{ data.unit_nama || '—' }}</template>
          </Column>
          <Column header="Aksi" style="width: 4.5rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Lihat detail PR"
                  title="Detail PR"
                  @click="emit('view-pr', data)"
                >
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
          <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" @change="onRowsChange" />
          <span><strong>{{ rangeText }}</strong> dari {{ total }}</span>
        </div>
        <div class="pl-pager-right">
          <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" aria-label="Sebelumnya" @click="goPage(currentPage - 1)">‹</button>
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
          <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" aria-label="Berikutnya" @click="goPage(currentPage + 1)">›</button>
        </div>
      </footer>
    </section>
  </div>
</template>
