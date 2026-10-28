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
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus, STATUS_ORDER, statusLabel } from './planStatus.js';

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
  /** Pilihan unit pengusul [{ label, value }]. */
  unitOptions: { type: Array, default: () => [] },
  /** Pilihan jenis pengadaan [{ label, value }]. */
  jenisOptions: { type: Array, default: () => [] },
  /** Fitur plan aktif menurut konfigurasi organisasi. */
  planEnabled: { type: Boolean, default: true },
});
const emit = defineEmits(['add', 'view', 'edit', 'submit', 'delete', 'error', 'meta']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatRupiahCompact, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Konteks jabatan aktif (scope list + multi-jabatan). */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextReady,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(props.moduleId);
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris paket halaman ini. */
const rows = ref([]);
/** Total paket sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter: tahun, unit, jenis, status ('' = semua). */
const filterTahun = ref(new Date().getFullYear());
const filterUnit = ref('');
const filterJenis = ref('');
const filterStatus = ref('');
/** Ringkasan server: jumlah per status, total pagu, tahun tersedia. */
const statusCounts = ref({});
const totalPagu = ref(0);
const tahunList = ref([]);
/** Urutan kolom (lazy): kunci whitelist server + arah PrimeVue (1 asc, -1 desc). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu aksi lain (kebab) + baris aktifnya. */
const rowMenuRef = ref(null);
const menuRow = ref(null);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Izin tombol. */
const canInsert = computed(() => props.planEnabled && can('plan_insert'));
const canUpdate = computed(() => props.planEnabled && can('plan_update'));
const canSubmit = computed(() => props.planEnabled && can('plan_submit'));
const canDelete = computed(() => props.planEnabled && can('plan_delete'));

/** Opsi Select tahun: tahun dari server + tahun terpilih. */
const tahunOptions = computed(() => {
  const set = new Set(tahunList.value);
  if (filterTahun.value) set.add(Number(filterTahun.value));
  return [...set].sort((a, b) => b - a).map((t) => ({ label: String(t), value: t }));
});
/** Opsi Select unit / jenis / status dengan pilihan "Semua". */
const unitSelect = computed(() => [{ label: 'Semua Unit', value: '' }, ...props.unitOptions]);
const jenisSelect = computed(() => [{ label: 'Semua Jenis', value: '' }, ...props.jenisOptions]);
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
/** v-model jabatan + reload list saat ganti. */
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    filterUnit.value = '';
    first.value = 0;
    void loadRows();
  },
});

/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahDisetujui = computed(() => Number(statusCounts.value.disetujui ?? 0));
const jumlahDraftRevisi = computed(
  () => Number(statusCounts.value.draft ?? 0) + Number(statusCounts.value.dikembalikan ?? 0),
);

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

/** Item menu kebab untuk baris aktif. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [{ label: 'Lihat detail', icon: 'pi pi-eye', command: () => emit('view', r) }];
  if (canSubmit.value && canSubmitStatus(r.plan_item_status)) {
    items.push({ label: 'Ajukan persetujuan', icon: 'pi pi-send', command: () => emit('submit', r) });
  }
  if (canDelete.value && canDeleteStatus(r.plan_item_status)) {
    items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => emit('delete', r) });
  }
  return items;
});

/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

// ============================================================
// HELPERS
// ============================================================
/** Rupiah lengkap atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Rupiah ringkas untuk kartu KPI — SSOT formatRupiahCompact. */
function compactRupiah(v) {
  return formatRupiahCompact(v);
}

/** Rentang jadwal "15 Okt 2026 – 20 Nov 2026". */
function jadwalText(row) {
  const a = row.plan_item_tgl_mulai_pengadaan;
  const b = row.plan_item_tgl_selesai_pengadaan || row.plan_item_tgl_target_kontrak;
  if (!a && !b) return '—';
  if (a && b) return `${formatDate(a, 'DM3Y')} – ${formatDate(b, 'DM3Y')}`;
  return formatDate(a || b, 'DM3Y');
}

/** Lama jadwal dalam hari ("36 hari"); kosong bila salah satu tanggal tidak ada. */
function durasiText(row) {
  const a = row.plan_item_tgl_mulai_pengadaan;
  const b = row.plan_item_tgl_selesai_pengadaan || row.plan_item_tgl_target_kontrak;
  if (!a || !b) return '';
  const days = Math.round((new Date(String(b).slice(0, 10)) - new Date(String(a).slice(0, 10))) / 86400000);
  return Number.isFinite(days) && days >= 0 ? `${days} hari` : '';
}

/** Parameter filter yang dikirim ke server (+ user_jabatan_id). */
function filterParams() {
  return withWorkContext({
    plan_tahun: filterTahun.value || undefined,
    unit: filterUnit.value || undefined,
    jenis_pengadaan_id: filterJenis.value || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar paket sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!workContextReady.value) {
    rows.value = [];
    total.value = 0;
    if (workContextError.value) emit('error', workContextError.value);
    return;
  }
  if (!can('plan_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'plan', 'list', {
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
    tahunList.value = res.summary?.tahun_options ?? [];
    emit('meta', res.summary ?? null);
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

/** Urut kolom (server-side); kolom `field` adalah kunci whitelist server. */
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

/** Buka menu aksi lain untuk satu baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Buka menu ekspor. */
function toggleExport(event) {
  exportMenuRef.value?.toggle(event);
}

/** Ekspor CSV seluruh paket sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'plan', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Paket', 'Unit', 'Jenis', 'Metode', 'Mulai pengadaan', 'Target kontrak', 'Pagu', 'Saldo', 'Status'];
    const lines = data.map((r) =>
      [
        r.plan_item_nama,
        r.plan_item_unit,
        r.jenis_pengadaan_nama,
        r.metode_nama,
        r.plan_item_tgl_mulai_pengadaan ? String(r.plan_item_tgl_mulai_pengadaan).slice(0, 10) : '',
        r.plan_item_tgl_target_kontrak ? String(r.plan_item_tgl_target_kontrak).slice(0, 10) : '',
        r.plan_item_pagu,
        r.plan_item_saldo,
        statusLabel(r.plan_item_status),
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
    a.download = `rup-${filterTahun.value || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} paket diekspor.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exporting.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(async () => {
  await loadJabatanOptions();
  await loadRows();
});

defineExpose({ reload: loadRows, withWorkContext, workContextReady });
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

    <!-- ── Judul + aksi utama ── -->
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
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
        <Button v-if="canInsert" label="Tambah Paket RUP" icon="pi pi-plus" size="small" class="pl-add" @click="emit('add')" />
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Paket</span>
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
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Disetujui</span>
          <strong class="pl-kpi-value">{{ jumlahDisetujui }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Draft &amp; Revisi</span>
          <strong class="pl-kpi-value">{{ jumlahDraftRevisi }}</strong>
        </div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
        <label for="pl-f-jabatan">Jabatan aktif</label>
        <Select
          id="pl-f-jabatan"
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
        <label for="pl-f-tahun">Tahun</label>
        <Select id="pl-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pl-f-unit">Unit</label>
        <Select id="pl-f-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Unit" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pl-f-jenis">Jenis</label>
        <Select id="pl-f-jenis" v-model="filterJenis" :options="jenisSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Jenis" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pl-f-status">Status</label>
        <Select id="pl-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari nama paket atau unit..."
          aria-label="Cari nama paket atau unit"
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
        data-key="plan_item_id"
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
              <p>Belum ada paket RUP untuk filter ini.</p>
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
            <span v-if="data.plan_item_uraian" class="pl-sub pl-clip">{{ data.plan_item_uraian }}</span>
          </template>
        </Column>
        <Column field="unit" header="Unit" sortable style="min-width: 10rem">
          <template #body="{ data }">
            <RefHighlightText :text="data.plan_item_unit || '—'" :keyword="appliedKeyword" />
            <span v-if="data.plan_item_pic" class="pl-sub">{{ data.plan_item_pic }}</span>
          </template>
        </Column>
        <Column field="jenis" header="Jenis & Metode" sortable style="min-width: 11rem">
          <template #body="{ data }">
            {{ data.jenis_pengadaan_nama || '—' }}
            <span class="pl-sub">{{ data.metode_nama || '—' }}</span>
          </template>
        </Column>
        <Column field="jadwal" header="Jadwal" sortable style="min-width: 11rem">
          <template #body="{ data }">
            {{ jadwalText(data) }}
            <span v-if="durasiText(data)" class="pl-sub">{{ durasiText(data) }}</span>
          </template>
        </Column>
        <Column field="pagu" header="Pagu & Saldo" sortable style="min-width: 11rem">
          <template #body="{ data }">
            <strong>{{ money(data.plan_item_pagu) }}</strong>
            <span class="pl-sub">Saldo: {{ money(data.plan_item_saldo) }}</span>
          </template>
        </Column>
        <Column field="status" header="Status" sortable style="min-width: 9.5rem">
          <template #body="{ data }"><RefStatusTag :status="data.plan_item_status" /></template>
        </Column>
        <Column header="Aksi" style="width: 9rem">
          <template #body="{ data }">
            <div class="pl-actions">
              <button type="button" class="pl-icon-btn" aria-label="Lihat detail paket" @click="emit('view', data)">
                <i class="pi pi-eye" aria-hidden="true"></i>
              </button>
              <button
                v-if="canUpdate && canEditStatus(data.plan_item_status)"
                type="button"
                class="pl-icon-btn"
                aria-label="Ubah paket"
                @click="emit('edit', data)"
              >
                <i class="pi pi-pencil" aria-hidden="true"></i>
              </button>
              <button type="button" class="pl-icon-btn" aria-label="Aksi lainnya" aria-haspopup="true" @click="openRowMenu($event, data)">
                <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
              </button>
            </div>
          </template>
        </Column>
      </DataTable>
      </div>
      <Menu ref="rowMenuRef" :model="rowMenuItems" popup />

      <!-- ── Footer: baris per halaman + paginasi ── -->
      <footer class="pl-pager">
        <div class="pl-pager-left">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> paket</span>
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
