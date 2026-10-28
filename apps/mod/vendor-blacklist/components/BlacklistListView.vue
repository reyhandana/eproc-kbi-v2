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
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import { labelJenis } from '../helpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul dari fw_modules.description. */
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  withWorkContext: { type: Function, default: (p) => p ?? {} },
  needsJabatanPicker: { type: Boolean, default: false },
  jabatanSelect: { type: Array, default: () => [] },
  activeUserJabatanId: { type: String, default: '' },
});
const emit = defineEmits(['add', 'open', 'revoke', 'error', 'jabatan-change']);

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { formatUserFacingError, formatDate } = useUtils();
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris halaman. */
const rows = ref([]);
/** Total server. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Sedang mengekspor. */
const exporting = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword terapan. */
const appliedKeyword = ref('');
/** Filter jenis ('' = semua). */
const filterJenis = ref('');
/** Filter status ('' = semua). */
const filterStatus = ref('');
/** Ringkasan kartu. */
const summary = ref({ berlaku: 0, sementara: 0, permanen: 0, dicabut: 0 });
/** Kolom urut whitelist. */
const sortField = ref('created_at');
/** Arah PrimeVue: -1 desc. */
const sortOrder = ref(-1);

// ============================================================
// COMPUTED
// ============================================================
/** Boleh mencatat. */
const canInsert = computed(() => can('blacklist_insert'));
/** Boleh mencabut. */
const canRevoke = computed(() => can('blacklist_revoke'));
/** Boleh ekspor. */
const canExport = computed(() => can('blacklist_export'));
/** Opsi jenis. */
const jenisSelect = [
  { label: 'Semua jenis', value: '' },
  { label: 'Sementara', value: 'sementara' },
  { label: 'Permanen', value: 'permanen' },
];
/** Opsi status. */
const statusSelect = [
  { label: 'Semua status', value: '' },
  { label: 'Berlaku', value: 'active' },
  { label: 'Berakhir', value: 'expired' },
  { label: 'Dicabut', value: 'revoked' },
];
/** Halaman aktif 1-based. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Jendela nomor halaman. */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = Math.max(1, pageCount.value - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris. */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Payload filter yang dipakai daftar dan ekspor. */
function filterPayload(extra = {}) {
  return {
    keyword: appliedKeyword.value || undefined,
    jenis: filterJenis.value || undefined,
    status: filterStatus.value || undefined,
    sort_field: sortField.value || undefined,
    sort_order: sortOrder.value === -1 ? 'desc' : 'asc',
    ...extra,
  };
}

/** Teks periode. */
function periode(row) {
  const mulai = row.vendor_blacklist_mulai ? formatDate(row.vendor_blacklist_mulai, 'DM3Y') : '—';
  if (row.vendor_blacklist_jenis === 'permanen' || !row.vendor_blacklist_selesai) return `${mulai} – tanpa batas`;
  return `${mulai} – ${formatDate(row.vendor_blacklist_selesai, 'DM3Y')}`;
}

/** Kutip sel CSV. */
function csvCell(value) {
  return `"${String(value ?? '').replace(/"/g, '""')}"`;
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('data_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'data', 'list', props.withWorkContext(filterPayload({
      page: currentPage.value,
      limit: limit.value,
    })));
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    if (res.summary) summary.value = res.summary;
    emit('error', '');
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dari halaman 1. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter = terapkan cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Urut server-side. */
function onSort(event) {
  sortField.value = event.sortField || 'created_at';
  sortOrder.value = event.sortOrder || -1;
  first.value = 0;
  void loadRows();
}

/** Pindah halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti jumlah baris. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Nomor urut lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Unduh CSV sesuai saringan aktif. */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'blacklist', 'export', props.withWorkContext(filterPayload()));
    const data = unwrapList(res.result);
    const header = ['Penyedia', 'Kode', 'Jenis', 'Status', 'Mulai', 'Berakhir', 'Alasan', 'Pencabutan'];
    const lines = [header, ...data.map((row) => [
      row.vendor_nama,
      row.vendor_kode,
      row.jenis_label || labelJenis(row.vendor_blacklist_jenis),
      row.status_label,
      row.vendor_blacklist_mulai,
      row.vendor_blacklist_selesai || '',
      row.vendor_blacklist_alasan,
      row.vendor_blacklist_cabut_alasan || '',
    ])];
    const csv = `\uFEFF${lines.map((cols) => cols.map(csvCell).join(',')).join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'daftar-hitam-penyedia.csv';
    link.click();
    URL.revokeObjectURL(link.href);
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

onMounted(loadRows);
defineExpose({ reload: loadRows });
</script>

<template>
  <div class="eproc-master-page">
    <div class="pl-page">
      <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true" />
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true" />
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="pl-crumbs-sep">/</span>
        <strong>{{ breadcrumbCurrent }}</strong>
      </nav>

      <header class="pl-head">
        <div>
          <h1 class="pl-title">{{ moduleTitle }}</h1>
        </div>
        <div class="flex flex-wrap align-items-center gap-2">
          <Button
            :label="summaryToggleLabel"
            :icon="summaryToggleIcon"
            severity="secondary"
            outlined
            size="small"
            @click="toggleSummary"
          />
          <Button
            v-if="canExport"
            label="Export"
            icon="pi pi-download"
            severity="secondary"
            outlined
            size="small"
            :loading="exporting"
            @click="exportCsv"
          />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang daftar"
            :loading="loading"
            @click="loadRows"
          />
          <Button
            v-if="canInsert"
            label="Catat daftar hitam"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            @click="emit('add')"
          />
        </div>
      </header>

      <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--danger"><i class="pi pi-ban" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Berlaku</span>
            <strong class="pl-kpi-value">{{ summary.berlaku ?? 0 }}</strong>
          </div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Sementara</span>
            <strong class="pl-kpi-value">{{ summary.sementara ?? 0 }}</strong>
          </div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-lock" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Permanen</span>
            <strong class="pl-kpi-value">{{ summary.permanen ?? 0 }}</strong>
          </div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Dicabut</span>
            <strong class="pl-kpi-value">{{ summary.dicabut ?? 0 }}</strong>
          </div>
        </article>
      </section>

      <section class="pl-filters">
        <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
          <label for="vbl-jabatan">Jabatan aktif</label>
          <Select
            id="vbl-jabatan"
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
          <label for="vbl-jenis">Jenis</label>
          <Select
            id="vbl-jenis"
            v-model="filterJenis"
            :options="jenisSelect"
            option-label="label"
            option-value="value"
            placeholder="Semua jenis"
            size="small"
            class="w-full"
            @change="applyFilters"
          />
        </div>
        <div class="pl-filter">
          <label for="vbl-status">Status</label>
          <Select
            id="vbl-status"
            v-model="filterStatus"
            :options="statusSelect"
            option-label="label"
            option-value="value"
            placeholder="Semua status"
            size="small"
            class="w-full"
            @change="applyFilters"
          />
        </div>
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true" />
          <input
            v-model="keyword"
            type="search"
            placeholder="Cari penyedia, kode, atau alasan…"
            aria-label="Cari"
            @keydown="onSearchKeydown"
          />
          <button
            v-if="keyword"
            type="button"
            class="pl-search-clear"
            aria-label="Hapus kata kunci"
            @click="clearKeyword"
          >
            <i class="pi pi-times" aria-hidden="true" />
          </button>
        </div>
        <Button label="Terapkan" icon="pi pi-filter" size="small" outlined @click="applyFilters" />
      </section>

      <section class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable
            class="pl-table"
            :value="rows"
            :loading="loading"
            data-key="vendor_blacklist_id"
            lazy
            removable-sort
            :sort-field="sortField"
            :sort-order="sortOrder"
            @sort="onSort"
          >
            <Column header="#" style="width: 3rem">
              <template #body="{ index }">{{ rowNo(index) }}</template>
            </Column>
            <Column field="vendor_nama" header="Penyedia" sortable sort-field="vendor_nama">
              <template #body="{ data }">
                <button type="button" class="pl-link" @click="emit('open', data)">
                  <RefHighlightText :text="data.vendor_nama" :keyword="appliedKeyword" />
                </button>
                <span class="vbl-sub">
                  <RefHighlightText :text="data.vendor_kode" :keyword="appliedKeyword" />
                </span>
              </template>
            </Column>
            <Column field="jenis" header="Jenis" sortable sort-field="jenis" style="width: 8rem">
              <template #body="{ data }">{{ data.jenis_label || labelJenis(data.vendor_blacklist_jenis) }}</template>
            </Column>
            <Column header="Periode" style="width: 14rem">
              <template #body="{ data }">{{ periode(data) }}</template>
            </Column>
            <Column header="Alasan">
              <template #body="{ data }">
                <span class="vbl-clip">
                  <RefHighlightText :text="data.vendor_blacklist_alasan" :keyword="appliedKeyword" />
                </span>
              </template>
            </Column>
            <Column field="status" header="Status" sortable sort-field="status" style="width: 9rem">
              <template #body="{ data }">
                <RefStatusTag :status="data.vendor_blacklist_status" />
              </template>
            </Column>
            <Column header="Aksi" style="width: 6.5rem">
              <template #body="{ data }">
                <div class="pl-actions">
                  <button type="button" class="pl-icon-btn" aria-label="Lihat detail" @click="emit('open', data)">
                    <i class="pi pi-eye" aria-hidden="true" />
                  </button>
                  <button
                    v-if="canRevoke && data.vendor_blacklist_status === 'active'"
                    type="button"
                    class="pl-icon-btn pl-icon-btn--danger"
                    aria-label="Cabut daftar hitam"
                    @click="emit('revoke', data)"
                  >
                    <i class="pi pi-undo" aria-hidden="true" />
                  </button>
                </div>
              </template>
            </Column>
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico"><i class="pi pi-ban" aria-hidden="true" /></span>
                <p>Belum ada catatan daftar hitam.</p>
              </div>
            </template>
          </DataTable>
        </div>
        <footer class="pl-pager">
          <div class="pl-pager-left">
            <span>Baris per halaman</span>
            <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" @change="onRowsChange" />
            <span><strong>{{ rangeText }}</strong> dari {{ total }}</span>
          </div>
          <div class="pl-pager-right">
            <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" @click="goPage(1)">«</button>
            <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" @click="goPage(currentPage - 1)">‹</button>
            <button
              v-for="p in pageNumbers"
              :key="p"
              type="button"
              class="pl-page-btn"
              :class="{ 'pl-page-btn--on': p === currentPage }"
              @click="goPage(p)"
            >
              {{ p }}
            </button>
            <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" @click="goPage(currentPage + 1)">›</button>
            <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" @click="goPage(pageCount)">»</button>
          </div>
        </footer>
      </section>
    </div>
  </div>
</template>
