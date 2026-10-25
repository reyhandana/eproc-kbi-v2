<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { kategoriLabel, STATUS_ORDER, statusLabel } from './rkapStatus.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul halaman dari metadata fw_modules (name). */
  moduleTitle: { type: String, default: '' },
  /** Subjudul halaman (description); kosong = disembunyikan. */
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu untuk breadcrumb (dari fw_modules.menu). */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['error']);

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
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris anggaran halaman ini. */
const rows = ref([]);
/** Total baris sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter: tahun, unit, kategori, status ('' = semua). */
const filterTahun = ref(new Date().getFullYear());
const filterUnit = ref('');
const filterKategori = ref('');
const filterStatus = ref('');
/** Ringkasan server: jumlah per status, total uang, opsi filter. */
const statusCounts = ref({});
const totalPagu = ref(0);
const totalRealisasi = ref(0);
const totalSaldo = ref(0);
const tahunList = ref([]);
const unitList = ref([]);
/** Urutan kolom (lazy): kunci whitelist server + arah PrimeVue (1 asc, -1 desc). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);
/** Sedang menjalankan sinkron dari sistem penganggaran. */
const syncing = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Opsi Select tahun: tahun dari server + tahun terpilih. */
const tahunOptions = computed(() => {
  const set = new Set(tahunList.value);
  if (filterTahun.value) set.add(Number(filterTahun.value));
  return [...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }));
});
/** Opsi Select unit / kategori / status. Kosong = semua. */
const unitSelect = computed(() => [
  { label: 'Semua Unit', value: '' },
  ...unitList.value.map((name) => ({ label: name, value: name })),
]);
const kategoriSelect = computed(() => [
  { label: 'Semua Kategori', value: '' },
  { label: 'CAPEX', value: 'capex' },
  { label: 'OPEX', value: 'opex' },
]);
const statusSelect = computed(() => [
  { label: 'Semua Status', value: '' },
  ...STATUS_ORDER.map((s) => ({ label: statusLabel(s), value: s })),
]);

/** Tombol Sinkronkan tampil bila pengguna berhak. */
const canSync = computed(() => can('rkap_sync'));

/** Kartu ringkasan mengikuti filter kecuali status. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));

/** Halaman aktif, jumlah halaman, dan jendela nomor halaman (maks. 5). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris yang tampil: "1–5". */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});

/** Opsi rows-per-page (angka). */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
/** Nomor urut baris (lintas halaman). */
function rowNo(index) {
  return first.value + index + 1;
}

/** Rupiah lengkap atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Rupiah ringkas untuk kartu: Rp18,75 M / Rp850 Jt. */
function compactRupiah(v) {
  const n = Number(v ?? 0);
  const fmt = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  if (n >= 1e12) return `Rp${fmt(n / 1e12)} T`;
  if (n >= 1e9) return `Rp${fmt(n / 1e9)} M`;
  if (n >= 1e6) return `Rp${fmt(n / 1e6)} Jt`;
  return formatRupiah(n);
}

/** Waktu baris terakhir diterima dari sistem sumber. */
function sinkronText(row) {
  return row.plan_rkap_disinkronkan_pada ? formatDate(row.plan_rkap_disinkronkan_pada, 'DM3Y_JAM') : '—';
}

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  return {
    tahun: filterTahun.value || undefined,
    unit: filterUnit.value || undefined,
    kategori: filterKategori.value || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar pos anggaran sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('rkap_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'rkap', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    totalPagu.value = Number(res.summary?.total_pagu ?? 0);
    totalRealisasi.value = Number(res.summary?.total_realisasi ?? 0);
    totalSaldo.value = Number(res.summary?.total_saldo ?? 0);
    tahunList.value = res.summary?.tahun_options ?? [];
    unitList.value = res.summary?.unit_options ?? [];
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

/** Urut kolom (server-side); field adalah kunci whitelist server. */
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

/** Ambil ulang rencana anggaran, lalu muat daftar dengan waktu sinkron baru. */
async function syncRows() {
  if (!can('rkap_sync') || syncing.value) return;
  syncing.value = true;
  try {
    const res = await module(props.moduleId, 'rkap', 'sync', {});
    toast.success(res.message || 'Pos anggaran disinkronkan.');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    syncing.value = false;
  }
}

/** Ekspor CSV seluruh baris sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'rkap', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode', 'Nama', 'Unit', 'Kategori', 'Akun', 'Pagu', 'Realisasi', 'Saldo', 'Status', 'Sumber', 'Disinkronkan'];
    const lines = data.map((r) =>
      [
        r.plan_rkap_kode,
        r.plan_rkap_nama,
        r.plan_rkap_unit,
        kategoriLabel(r.plan_rkap_kategori),
        r.plan_rkap_akun,
        r.plan_rkap_pagu,
        r.plan_rkap_realisasi,
        r.plan_rkap_saldo,
        statusLabel(r.plan_rkap_status),
        r.plan_rkap_sumber,
        r.plan_rkap_disinkronkan_pada ? String(r.plan_rkap_disinkronkan_pada).slice(0, 19) : '',
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `rkap-${filterTahun.value || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} baris diekspor.`);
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
        <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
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
        <Button
          v-if="canSync"
          label="Sinkronkan"
          icon="pi pi-sync"
          size="small"
          :loading="syncing"
          :disabled="syncing"
          @click="syncRows"
        />
      </div>
    </header>

    <Message severity="info" :closable="false" class="pl-note">
      Rencana anggaran ini diambil dari sistem penganggaran. Angka tidak diubah di sini. Gunakan Sinkronkan untuk memperbarui data.
    </Message>

    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Jumlah Pos</span>
          <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-wallet" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Pagu</span>
          <strong class="pl-kpi-value">{{ compactRupiah(totalPagu) }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-chart-line" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Realisasi</span>
          <strong class="pl-kpi-value">{{ compactRupiah(totalRealisasi) }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Saldo</span>
          <strong class="pl-kpi-value">{{ compactRupiah(totalSaldo) }}</strong>
        </div>
      </article>
    </section>

    <section class="pl-filters">
      <div class="pl-filter">
        <label for="prk-f-tahun">Tahun</label>
        <Select id="prk-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="prk-f-unit">Unit</label>
        <Select id="prk-f-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Unit" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="prk-f-kategori">Kategori</label>
        <Select id="prk-f-kategori" v-model="filterKategori" :options="kategoriSelect" option-label="label" option-value="value" size="small" placeholder="Semua Kategori" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="prk-f-status">Status</label>
        <Select id="prk-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari kode, nama, atau unit..."
          aria-label="Cari kode, nama, atau unit"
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
          data-key="plan_rkap_id"
          lazy
          removable-sort
          :sort-field="sortField"
          :sort-order="sortOrder"
          class="pl-table"
          @sort="onSort"
        >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-wallet"></i></span>
              <p>Belum ada rencana anggaran untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="nama" header="Rencana Anggaran" sortable style="min-width: 16rem">
            <template #body="{ data }">
              <span class="pl-name">
                <RefHighlightText :text="data.plan_rkap_nama" :keyword="appliedKeyword" />
              </span>
              <span class="pl-sub pl-clip">
                <RefHighlightText :text="data.plan_rkap_kode" :keyword="appliedKeyword" />
                <template v-if="data.plan_rkap_uraian"> · {{ data.plan_rkap_uraian }}</template>
              </span>
            </template>
          </Column>
          <Column field="unit" header="Unit" sortable style="min-width: 11rem">
            <template #body="{ data }">
              <RefHighlightText :text="data.plan_rkap_unit || '—'" :keyword="appliedKeyword" />
              <span v-if="data.plan_rkap_akun" class="pl-sub">Akun {{ data.plan_rkap_akun }}</span>
            </template>
          </Column>
          <Column field="kategori" header="Kategori" sortable style="min-width: 7rem">
            <template #body="{ data }">
              <span class="drc-status-tag" :class="data.plan_rkap_kategori === 'capex' ? 'drc-status-tag--info' : 'drc-status-tag--warn'">
                {{ kategoriLabel(data.plan_rkap_kategori) }}
              </span>
            </template>
          </Column>
          <Column field="pagu" header="Pagu & Saldo" sortable style="min-width: 12rem">
            <template #body="{ data }">
              <strong>{{ money(data.plan_rkap_pagu) }}</strong>
              <span class="pl-sub">Realisasi {{ money(data.plan_rkap_realisasi) }}</span>
              <span class="pl-sub">Saldo {{ money(data.plan_rkap_saldo) }}</span>
            </template>
          </Column>
          <Column header="Sumber" style="min-width: 9rem">
            <template #body="{ data }">
              {{ data.plan_rkap_sumber || '—' }}
              <span class="pl-sub">{{ sinkronText(data) }}</span>
            </template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 8rem">
            <template #body="{ data }"><RefStatusTag :status="data.plan_rkap_status" /></template>
          </Column>
        </DataTable>
      </div>

      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> pos</span>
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
