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
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import { TUGAS_ICON, TUGAS_LABEL, TUGAS_TONE } from './planStatus.js';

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
const emit = defineEmits(['view', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + toast + formatter
const { module } = useApi();
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris tugas approval halaman ini. */
const rows = ref([]);
/** Total tugas sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter: tahun, unit, jenis ('' = semua) dan status tugas (default menunggu). */
const filterTahun = ref(null);
const filterUnit = ref('');
const filterJenis = ref('');
const filterStatus = ref('menunggu');
/** Ringkasan personal server: hitungan per status, total pagu menunggu, opsi filter. */
const summary = ref({ status_counts: {}, pagu_menunggu: 0, tahun_options: [], unit_options: [], jenis_options: [] });
/** Urutan kolom (lazy): kunci whitelist server + arah PrimeVue (1 asc, -1 desc). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Kartu ringkasan personal. */
const counts = computed(() => summary.value.status_counts ?? {});
const jumlahMenunggu = computed(() => Number(counts.value.menunggu ?? 0));
const jumlahDisetujui = computed(() => Number(counts.value.disetujui ?? 0));
const jumlahDitolakRevisi = computed(() => Number(counts.value.ditolak ?? 0) + Number(counts.value.dikembalikan ?? 0));

/** Opsi Select filter. */
const tahunSelect = computed(() => [
  { label: 'Semua Tahun', value: null },
  ...(summary.value.tahun_options ?? []).map((t) => ({ label: String(t), value: t })),
]);
const unitSelect = computed(() => [
  { label: 'Semua Unit', value: '' },
  ...(summary.value.unit_options ?? []).map((u) => ({ label: u, value: u })),
]);
const jenisSelect = computed(() => [
  { label: 'Semua Jenis', value: '' },
  ...(summary.value.jenis_options ?? []).map((j) => ({ label: j.nama, value: j.id })),
]);
const statusSelect = [
  { label: 'Menunggu Anda', value: 'menunggu' },
  { label: 'Disetujui', value: 'disetujui' },
  { label: 'Ditolak', value: 'ditolak' },
  { label: 'Revisi', value: 'dikembalikan' },
  { label: 'Semua Status', value: 'semua' },
];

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

/** Nomor urut baris (lintas halaman). */
function rowNo(index) {
  return first.value + index + 1;
}

/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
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

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  return {
    status: filterStatus.value,
    plan_tahun: filterTahun.value || undefined,
    unit: filterUnit.value || undefined,
    jenis_pengadaan_id: filterJenis.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar tugas sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'approval', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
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

/** Urut kolom (server-side); `field` adalah kunci whitelist server. */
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

/** Ekspor CSV seluruh tugas sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'approval', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode', 'Paket', 'Unit', 'Jenis', 'Metode', 'Diajukan oleh', 'Diajukan', 'Pagu', 'Saldo', 'Status'];
    const lines = data.map((r) =>
      [
        r.plan_item_kode,
        r.plan_item_nama,
        r.plan_item_unit,
        r.jenis_pengadaan_nama,
        r.metode_nama,
        r.pemohon_nama,
        r.diajukan_pada ? String(r.diajukan_pada).slice(0, 10) : '',
        r.plan_item_pagu,
        r.plan_item_saldo,
        TUGAS_LABEL[r.approval_tugas_status] || r.approval_tugas_status,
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
    a.download = 'approval-rup.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} tugas diekspor.`);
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
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Menunggu Anda</span>
          <strong class="pl-kpi-value">{{ jumlahMenunggu }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-wallet" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Pagu Menunggu</span>
          <strong class="pl-kpi-value">{{ compactRupiah(summary.pagu_menunggu) }}</strong>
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
        <span class="pl-kpi-icon pl-kpi-icon--red"><i class="pi pi-replay" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Ditolak &amp; Revisi</span>
          <strong class="pl-kpi-value">{{ jumlahDitolakRevisi }}</strong>
        </div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="pa-f-tahun">Tahun</label>
        <Select id="pa-f-tahun" v-model="filterTahun" :options="tahunSelect" option-label="label" option-value="value" size="small" placeholder="Semua Tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pa-f-unit">Unit</label>
        <Select id="pa-f-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Unit" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pa-f-jenis">Jenis</label>
        <Select id="pa-f-jenis" v-model="filterJenis" :options="jenisSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Jenis" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pa-f-status">Status</label>
        <Select id="pa-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari nama paket, unit, atau kode..."
          aria-label="Cari nama paket, unit, atau kode"
          @keydown="onSearchKeydown"
        />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <!-- ── Tabel ── -->
    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable
          :value="rows"
          :loading="loading"
          data-key="approval_tugas_id"
          lazy
          removable-sort
          :sort-field="sortField"
          :sort-order="sortOrder"
          class="pl-table"
          scrollable
          scroll-height="flex"
          @sort="onSort"
      >
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>{{ filterStatus === 'menunggu' ? 'Tidak ada paket yang menunggu persetujuan Anda.' : 'Tidak ada data untuk filter ini.' }}</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="nama" header="Paket" sortable style="min-width: 14rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)">
                <RefHighlightText :text="data.plan_item_nama" :keyword="appliedKeyword" />
              </button>
              <span v-if="data.plan_item_kode" class="pl-sub">{{ data.plan_item_kode }}</span>
            </template>
          </Column>
          <Column field="unit" header="Unit" sortable style="min-width: 10rem">
            <template #body="{ data }">
              <RefHighlightText :text="data.plan_item_unit || '—'" :keyword="appliedKeyword" />
              <span class="pl-sub">Tahun {{ data.plan_tahun }}</span>
            </template>
          </Column>
          <Column field="jenis" header="Jenis & Metode" sortable style="min-width: 11rem">
            <template #body="{ data }">
              {{ data.jenis_pengadaan_nama || '—' }}
              <span class="pl-sub">{{ data.metode_nama || '—' }}</span>
            </template>
          </Column>
          <Column field="diajukan" header="Diajukan" sortable style="min-width: 10rem">
            <template #body="{ data }">
              {{ formatDate(data.diajukan_pada, 'DM3Y') }}
              <span class="pl-sub">Oleh {{ data.pemohon_nama || '—' }}</span>
            </template>
          </Column>
          <Column field="pagu" header="Pagu & Saldo" sortable style="min-width: 11rem">
            <template #body="{ data }">
              <strong>{{ money(data.plan_item_pagu) }}</strong>
              <span class="pl-sub">Saldo: {{ money(data.plan_item_saldo) }}</span>
            </template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }">
              <span class="drc-status-tag" :class="`drc-status-tag--${TUGAS_TONE[data.approval_tugas_status] || 'inactive'}`">
                <i :class="TUGAS_ICON[data.approval_tugas_status] || 'pi pi-circle'" aria-hidden="true"></i>
                {{ TUGAS_LABEL[data.approval_tugas_status] || data.approval_tugas_status }}
              </span>
              <span class="pl-sub">Langkah {{ data.approval_tugas_urutan }}</span>
            </template>
          </Column>
          <Column header="Aksi" style="width: 9.5rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <Button
                  v-if="data.approval_tugas_status === 'menunggu'"
                  label="Tinjau"
                  icon="pi pi-check-square"
                  size="small"
                  @click="emit('view', data)"
                />
              </div>
            </template>
          </Column>
        </DataTable>
      </div>

      <!-- ── Footer: baris per halaman + paginasi ── -->
      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> tugas</span>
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
