<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import AppHighlightText from '@/components/ui/AppHighlightText.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { canActivateContractStatus, canUpdateContractMetaStatus, mapLegacyContractStatus } from '../helpers.ts';
import { STATUS_ICON, STATUS_ORDER, STATUS_TONE, statusLabel, typeLabel } from './contractStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul halaman dari metadata fw_modules. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul halaman; kosong = disembunyikan. */
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Aktor penyedia: sembunyikan filter vendor. */
  vendorScope: { type: Boolean, default: false },
});
const emit = defineEmits(['view', 'edit', 'activate', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
/** Dispatcher API + RBAC + formatter daftar. */
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
/** Kartu ringkasan default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris kontrak halaman ini. */
const rows = ref([]);
/** Total sesuai filter. */
const total = ref(0);
/** Sedang memuat daftar. */
const loading = ref(false);
/** Kata kunci yang diketik dan yang sudah diterapkan. */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter tahun, unit, vendor, jenis, status. */
const filterTahun = ref('');
const filterUnit = ref('');
const filterVendor = ref('');
const filterJenis = ref('');
const filterStatus = ref('');
/** Ringkasan server (hitungan status tidak memakai filter status). */
const statusCounts = ref({});
const totalNilai = ref(0);
const tahunList = ref([]);
const unitList = ref([]);
const vendorList = ref([]);
/** Urutan lazy: kunci whitelist + arah PrimeVue (1 / -1). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu kebab dan menu ekspor. */
const rowMenuRef = ref(null);
const menuRow = ref(null);
const exportMenuRef = ref(null);
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Izin aksi baris. */
const canUpdate = computed(() => can('contract_update_meta'));
const canActivate = computed(() => can('contract_activate'));

/** Opsi tahun dari data yang terlihat aktor. */
const tahunOptions = computed(() => {
  const set = new Set(tahunList.value.map((t) => Number(t)).filter((n) => Number.isFinite(n)));
  if (filterTahun.value) set.add(Number(filterTahun.value));
  return [{ label: 'Semua tahun', value: '' }, ...[...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }))];
});
/** Opsi unit / vendor / jenis / status. */
const unitSelect = computed(() => [
  { label: 'Semua unit', value: '' },
  ...unitList.value.map((r) => ({ label: r.organisasi_nama || 'Unit', value: r.organisasi_id })),
]);
const vendorSelect = computed(() => [
  { label: 'Semua penyedia', value: '' },
  ...vendorList.value.map((r) => ({ label: r.vendor_nama || 'Penyedia', value: r.vendor_id })),
]);
const jenisSelect = computed(() => [
  { label: 'Semua jenis', value: '' },
  { label: 'Barang', value: 'barang' },
  { label: 'Jasa', value: 'jasa' },
  { label: 'Konstruksi', value: 'konstruksi' },
]);
const statusSelect = computed(() => [
  { label: 'Semua status', value: '' },
  ...STATUS_ORDER.map((s) => ({ label: statusLabel(s), value: s })),
]);

/** Angka kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((sum, n) => sum + Number(n || 0), 0));
const jumlahAktif = computed(() => Number(statusCounts.value.active ?? 0));
const jumlahSelesai = computed(() => Number(statusCounts.value.completed ?? 0) + Number(statusCounts.value.closed ?? 0));

/** Jendela nomor halaman (maks. 5). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value) || 1));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = Math.max(1, pageCount.value - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris "1–5". */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
/** Pilihan baris per halaman. */
const rowsOptions = computed(() => {
  const set = new Set([10, 25, 50, ...rowsPerPageOptions.filter((n) => n >= 10 && n <= 100)]);
  return [...set].sort((a, b) => a - b);
});

/** Item menu kebab baris aktif. */
const rowMenuItems = computed(() => {
  const row = menuRow.value;
  if (!row) return [];
  const items = [{ label: 'Lihat detail', icon: 'pi pi-eye', command: () => emit('view', row) }];
  if (canActivate.value && canActivateContractStatus(canonicalStatus(row.contract_status))) {
    items.push({ label: 'Aktifkan', icon: 'pi pi-check', command: () => emit('activate', row) });
  }
  return items;
});

/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
/** Status kanonik untuk aturan tombol; nilai tak dikenal dibiarkan mentah. */
function canonicalStatus(status) {
  try {
    return mapLegacyContractStatus(status);
  } catch {
    return String(status ?? '');
  }
}

/** Rupiah atau strip. */
function money(value) {
  return value == null || value === '' ? '—' : formatRupiah(Number(value));
}

/** Rupiah ringkas untuk kartu. */
function compactRupiah(value) {
  const n = Number(value ?? 0);
  const fmt = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  if (n >= 1e12) return `Rp${fmt(n / 1e12)} T`;
  if (n >= 1e9) return `Rp${fmt(n / 1e9)} M`;
  if (n >= 1e6) return `Rp${fmt(n / 1e6)} Jt`;
  return formatRupiah(n);
}

/** Nilai berjalan, fallback nilai penutupan. */
function nilaiBerjalan(row) {
  return row.current_value ?? row.contract_nilai;
}

/** Rentang periode kontrak. */
function periodeText(row) {
  const a = row.contract_mulai;
  const b = row.contract_selesai;
  if (!a && !b) return '—';
  if (a && b) return `${formatDate(a, 'DM3Y')} – ${formatDate(b, 'DM3Y')}`;
  return formatDate(a || b, 'DM3Y');
}

/** Judul baris: judul pelaksanaan atau nomor. */
function rowTitle(row) {
  return String(row.contract_title || row.contract_nomor || 'Kontrak');
}

/** Payload list: array langsung atau bungkus lama. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  return {
    tahun: filterTahun.value || undefined,
    owner_unit_id: filterUnit.value || undefined,
    vendor_id: props.vendorScope ? undefined : filterVendor.value || undefined,
    contract_type: filterJenis.value || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar sesuai filter, urutan, dan halaman. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('contract_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'contract', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    totalNilai.value = Number(res.summary?.total_nilai ?? 0);
    tahunList.value = res.summary?.tahun_options ?? [];
    unitList.value = res.summary?.unit_options ?? [];
    vendorList.value = res.summary?.vendor_options ?? [];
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

/** Hapus kata kunci lalu muat ulang. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter pada kolom cari. */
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

/** Pindah halaman bernomor. */
function goPage(page) {
  const next = Math.min(Math.max(1, page), pageCount.value);
  first.value = (next - 1) * limit.value;
  void loadRows();
}

/** Ganti jumlah baris per halaman. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Buka menu aksi satu baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Buka menu ekspor. */
function toggleExport(event) {
  exportMenuRef.value?.toggle(event);
}

/** Ekspor CSV sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'contract', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const head = ['Nomor', 'Judul', 'Penyedia', 'Unit', 'Jenis', 'Mulai', 'Selesai', 'Nilai', 'Status'];
    const lines = data.map((row) =>
      [
        row.contract_nomor,
        row.contract_title,
        row.vendor_nama,
        row.unit_nama,
        typeLabel(row.contract_type),
        row.contract_mulai ? String(row.contract_mulai).slice(0, 10) : '',
        row.contract_selesai ? String(row.contract_selesai).slice(0, 10) : '',
        nilaiBerjalan(row),
        statusLabel(canonicalStatus(row.contract_status)),
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`\uFEFF${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kontrak-${filterTahun.value || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} kontrak diekspor.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(loadRows);

defineExpose({ reload: loadRows });
</script>

<template>
  <div class="ct-page">
    <nav v-if="breadcrumbCurrent" class="ct-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup">
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <span>{{ breadcrumbGroup }}</span>
      </template>
      <span class="ct-crumbs-sep">/</span>
      <strong>{{ breadcrumbCurrent }}</strong>
    </nav>

    <header class="ct-head">
      <div class="min-w-0">
        <h1 class="ct-title">{{ moduleTitle }}</h1>
        <p v-if="moduleSubtitle" class="ct-subtitle">{{ moduleSubtitle }}</p>
      </div>
      <div class="flex flex-wrap align-items-center gap-2">
        <Button
          :icon="summaryToggleIcon"
          severity="secondary"
          outlined
          size="small"
          :aria-label="summaryToggleLabel"
          :aria-pressed="showSummary"
          @click="toggleSummary"
        />
        <Button severity="secondary" outlined size="small" :loading="exporting" aria-haspopup="true" @click="toggleExport">
          <i class="pi pi-download" aria-hidden="true"></i>
          <span>Export</span>
          <i class="pi pi-angle-down" aria-hidden="true"></i>
        </Button>
        <Menu ref="exportMenuRef" :model="exportItems" popup />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <section v-if="showSummary" class="ct-kpis" aria-label="Ringkasan">
      <article class="ct-kpi">
        <span class="ct-kpi-icon ct-kpi-icon--blue"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
        <div>
          <span class="ct-kpi-label">Total kontrak</span>
          <strong class="ct-kpi-value">{{ jumlahTotal }}</strong>
        </div>
      </article>
      <article class="ct-kpi">
        <span class="ct-kpi-icon ct-kpi-icon--green"><i class="pi pi-wallet" aria-hidden="true"></i></span>
        <div>
          <span class="ct-kpi-label">Nilai berjalan</span>
          <strong class="ct-kpi-value">{{ compactRupiah(totalNilai) }}</strong>
        </div>
      </article>
      <article class="ct-kpi">
        <span class="ct-kpi-icon ct-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <span class="ct-kpi-label">Aktif</span>
          <strong class="ct-kpi-value">{{ jumlahAktif }}</strong>
        </div>
      </article>
      <article class="ct-kpi">
        <span class="ct-kpi-icon ct-kpi-icon--orange"><i class="pi pi-flag" aria-hidden="true"></i></span>
        <div>
          <span class="ct-kpi-label">Selesai &amp; ditutup</span>
          <strong class="ct-kpi-value">{{ jumlahSelesai }}</strong>
        </div>
      </article>
    </section>

    <section class="ct-filters">
      <div class="ct-filter">
        <label for="ct-f-tahun">Tahun</label>
        <Select id="ct-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" placeholder="Semua tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="ct-filter">
        <label for="ct-f-unit">Unit</label>
        <Select id="ct-f-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua unit" class="w-full" @change="applyFilters" />
      </div>
      <div v-if="!vendorScope" class="ct-filter">
        <label for="ct-f-vendor">Penyedia</label>
        <Select id="ct-f-vendor" v-model="filterVendor" :options="vendorSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua penyedia" class="w-full" @change="applyFilters" />
      </div>
      <div class="ct-filter">
        <label for="ct-f-jenis">Jenis</label>
        <Select id="ct-f-jenis" v-model="filterJenis" :options="jenisSelect" option-label="label" option-value="value" size="small" placeholder="Semua jenis" class="w-full" @change="applyFilters" />
      </div>
      <div class="ct-filter">
        <label for="ct-f-status">Status</label>
        <Select id="ct-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua status" class="w-full" @change="applyFilters" />
      </div>
      <div class="ct-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari nomor, judul, atau penyedia..." aria-label="Cari kontrak" @keydown="onSearchKeydown" />
        <button v-if="keyword" type="button" class="ct-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <section class="ct-table-card">
      <div class="ct-table-scroll">
        <DataTable
          :value="rows"
          :loading="loading"
          data-key="contract_id"
          lazy
          removable-sort
          :sort-field="sortField"
          :sort-order="sortOrder"
          class="ct-table"
          @sort="onSort"
        >
          <template #empty>
            <div class="ct-empty">
              <i class="pi pi-briefcase" aria-hidden="true"></i>
              <p>Belum ada kontrak untuk filter ini.</p>
            </div>
          </template>
          <Column field="judul" header="Kontrak" sortable style="min-width: 14rem">
            <template #body="{ data }">
              <button type="button" class="ct-link" @click="emit('view', data)">
                <AppHighlightText :text="rowTitle(data)" :keyword="appliedKeyword" />
              </button>
              <span v-if="data.contract_nomor && data.contract_title" class="ct-sub">{{ data.contract_nomor }}</span>
            </template>
          </Column>
          <Column field="vendor" header="Penyedia" sortable style="min-width: 10rem">
            <template #body="{ data }">
              <AppHighlightText :text="data.vendor_nama || '—'" :keyword="appliedKeyword" />
            </template>
          </Column>
          <Column field="unit" header="Unit &amp; jenis" sortable style="min-width: 10rem">
            <template #body="{ data }">
              {{ data.unit_nama || '—' }}
              <span class="ct-sub">{{ typeLabel(data.contract_type) }}</span>
            </template>
          </Column>
          <Column field="mulai" header="Periode" sortable style="min-width: 11rem">
            <template #body="{ data }">{{ periodeText(data) }}</template>
          </Column>
          <Column field="nilai" header="Nilai berjalan" sortable style="min-width: 9rem">
            <template #body="{ data }"><strong>{{ money(nilaiBerjalan(data)) }}</strong></template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }">
              <span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[canonicalStatus(data.contract_status)] || 'inactive'}`">
                <i :class="STATUS_ICON[canonicalStatus(data.contract_status)] || 'pi pi-circle'" aria-hidden="true"></i>
                {{ statusLabel(canonicalStatus(data.contract_status)) }}
              </span>
            </template>
          </Column>
          <Column header="Aksi" style="width: 8rem">
            <template #body="{ data }">
              <div class="ct-actions">
                <button type="button" class="ct-icon-btn" aria-label="Lihat detail kontrak" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canUpdate && canUpdateContractMetaStatus(canonicalStatus(data.contract_status))"
                  type="button"
                  class="ct-icon-btn"
                  aria-label="Ubah data kontrak"
                  @click="emit('edit', data)"
                >
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button type="button" class="ct-icon-btn" aria-label="Aksi lain" @click="openRowMenu($event, data)">
                  <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                </button>
              </div>
            </template>
          </Column>
        </DataTable>
      </div>
      <footer class="ct-pager">
        <div class="ct-pager-left">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="rowsOptions" size="small" class="ct-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
          <strong>{{ rangeText }} dari {{ total }}</strong>
        </div>
        <div class="ct-pager-right">
          <button type="button" class="ct-page-btn" aria-label="Halaman sebelumnya" :disabled="currentPage <= 1" @click="goPage(currentPage - 1)">
            <i class="pi pi-angle-left" aria-hidden="true"></i>
          </button>
          <button
            v-for="page in pageNumbers"
            :key="page"
            type="button"
            class="ct-page-btn"
            :class="{ 'ct-page-btn--on': page === currentPage }"
            :aria-label="`Halaman ${page}`"
            :aria-current="page === currentPage ? 'page' : undefined"
            @click="goPage(page)"
          >
            {{ page }}
          </button>
          <button type="button" class="ct-page-btn" aria-label="Halaman berikutnya" :disabled="currentPage >= pageCount" @click="goPage(currentPage + 1)">
            <i class="pi pi-angle-right" aria-hidden="true"></i>
          </button>
        </div>
      </footer>
      <Menu ref="rowMenuRef" :model="rowMenuItems" popup />
    </section>
  </div>
</template>
