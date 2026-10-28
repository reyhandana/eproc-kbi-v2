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
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import ProgressDonut from './ProgressDonut.vue';
import RefStatusTag from './RefStatusTag.vue';
import { canCancelStatus, canEditStatus, canPublishStatus, canRetenderStatus, STATUS_ORDER_KATALOG, statusLabel } from './paketStatus.js';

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
  /**
   * Kunci metode (`md_metode.metode_kode`) — sembunyikan tab metode dan
   * selalu kirim `metode_kode` ke server (modul paket-tender dll.).
   */
  lockedMetodeKode: { type: String, default: '' },
});
const emit = defineEmits(['add', 'view', 'proses', 'edit', 'publish', 'cancel', 'retender', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini & form + toast + formatter
const { module } = useApi();
const { can, canModule } = useRbac(props.moduleId);
const { can: canEntry } = useRbac('paket-edit');
// Buka kertas kerja pengadaan (procurement-process) dari baris paket.
const { openProcurementProcess } = useProcurementProcess(props.moduleId);
/** Tombol play hanya bila user punya akses kertas kerja. */
const canOpenProcess = computed(() => canModule('procurement-process'));
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatRupiahCompact, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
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
/** Filter: tahun, unit, metode (tab), status, pengumuman ('' = semua). */
const filterTahun = ref('');
const filterUnit = ref('');
const filterMetode = ref('');
const filterStatus = ref('');
const filterPengumuman = ref('');
/** Ringkasan server: jumlah per status, total HPS, opsi filter. */
const statusCounts = ref({});
const totalHps = ref(0);
const tahunList = ref([]);
const metodeList = ref([]);
const unitList = ref([]);
/** Jumlah paket per metode untuk tab. */
const metodeCounts = ref({});
/** Urutan kolom (lazy): kunci whitelist server + arah PrimeVue (1 asc, -1 desc). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu aksi lain (kebab) + baris aktifnya. */
const rowMenuRef = ref(null);
const menuRow = ref(null);
/** Menu ekspor + status ekspor. */
const exportMenuRef = ref(null);
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Izin tombol (insert/ubah data hanya di procurement-request). */
const canUpdate = computed(() => canEntry('paket_update'));
const canPublish = computed(() => can('paket_publish'));
const canCancel = computed(() => can('paket_cancel'));
const canRetender = computed(() => can('paket_retender'));

/** Opsi Select dengan pilihan "Semua". */
const tahunSelect = computed(() => [
  { label: 'Semua Tahun', value: '' },
  ...tahunList.value.map((t) => ({ label: String(t), value: t })),
]);
const unitSelect = computed(() => [
  { label: 'Semua Unit', value: '' },
  ...unitList.value.map((u) => ({ label: u.organisasi_nama, value: u.organisasi_id })),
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

const pengumumanSelect = [
  { label: 'Semua Pengumuman', value: '' },
  { label: 'Sudah diumumkan', value: 'sudah' },
  { label: 'Belum diumumkan', value: 'belum' },
];
const statusSelect = computed(() => [
  { label: 'Semua Status', value: '' },
  ...STATUS_ORDER_KATALOG.map((s) => ({ label: statusLabel(s), value: s })),
]);

/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahBerjalan = computed(
  () => ['published', 'berjalan', 'evaluasi'].reduce((a, k) => a + Number(statusCounts.value[k] ?? 0), 0),
);
const jumlahDraft = computed(() => Number(statusCounts.value.draft ?? 0));
/** Jumlah semua paket lintas metode untuk tab "Semua". */
const jumlahSemuaMetode = computed(() => Object.values(metodeCounts.value).reduce((a, b) => a + Number(b), 0));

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
  if (r.paket_status !== 'draft') items.push({ label: 'Detail proses', icon: 'pi pi-sitemap', command: () => emit('proses', r) });
  if (canPublish.value && canPublishStatus(r.paket_status)) {
    items.push({ label: 'Umumkan paket', icon: 'pi pi-megaphone', command: () => emit('publish', r) });
  }
  if (canRetender.value && canRetenderStatus(r.paket_status)) {
    items.push({ label: 'Tender ulang', icon: 'pi pi-refresh', command: () => emit('retender', r) });
  }
  if (canCancel.value && canCancelStatus(r.paket_status)) {
    items.push({ separator: true });
    items.push({ label: 'Batalkan', icon: 'pi pi-ban', class: 'pl-menu-danger', command: () => emit('cancel', r) });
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

/** Periode pengadaan ringkas: "1 Jun 2026 – 30 Sep 2026". */
function periodeText(row) {
  const a = row.paket_tanggal_mulai ? formatDate(row.paket_tanggal_mulai, 'DM3Y') : '';
  const b = row.paket_tanggal_selesai ? formatDate(row.paket_tanggal_selesai, 'DM3Y') : '';
  return a || b ? `${a || '…'} – ${b || '…'}` : '—';
}

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  const locked = String(props.lockedMetodeKode ?? '').trim();
  return withWorkContext({
    tahun: filterTahun.value || undefined,
    organisasi_id: filterUnit.value || undefined,
    pengumuman: filterPengumuman.value || undefined,
    /** Tanpa kunci: filter tab metode; dengan kunci: server pakai metode_kode. */
    metode_id: locked ? undefined : filterMetode.value || undefined,
    metode_kode: locked || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  });
}

/** Apakah tab metode disembunyikan (modul scoped). */
const metodeLocked = computed(() => Boolean(String(props.lockedMetodeKode ?? '').trim()));

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar ProcReq sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!workContextReady.value) {
    rows.value = [];
    total.value = 0;
    if (workContextError.value) emit('error', workContextError.value);
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'paket', 'list', {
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
    metodeList.value = res.summary?.metode_options ?? [];
    unitList.value = res.summary?.unit_options ?? [];
    metodeCounts.value = res.summary?.metode_counts ?? {};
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

/** Pilih tab metode ('' = semua). */
function pickMetode(id) {
  filterMetode.value = id;
  applyFilters();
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

/** Ekspor CSV seluruh ProcReq sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'paket', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode', 'Judul', 'Unit', 'Metode', 'Periode', 'Pagu', 'HPS', 'Tahap Aktif', 'Status'];
    const lines = data.map((r) =>
      [
        r.paket_kode,
        r.paket_judul,
        r.unit_nama,
        r.metode_nama,
        periodeText(r),
        r.paket_pagu,
        r.paket_hps,
        r.tahap_aktif,
        statusLabel(r.paket_status),
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paket-pengadaan-${filterTahun.value || 'semua'}.csv`;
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
        <!-- Bentuk/ubah data pengadaan hanya di modul procurement-request -->
      </div>
    </header>

    <!-- ── Tab per metode pengadaan (disembunyikan bila modul scoped) ── -->
    <nav v-if="!metodeLocked" class="pk-tabs" aria-label="Metode pengadaan">
      <button type="button" class="pk-tab" :class="{ 'pk-tab--on': filterMetode === '' }" @click="pickMetode('')">
        Semua <span class="pk-tab-count">{{ jumlahSemuaMetode }}</span>
      </button>
      <button
        v-for="m in metodeList"
        :key="m.metode_id"
        type="button"
        class="pk-tab"
        :class="{ 'pk-tab--on': filterMetode === m.metode_id }"
        @click="pickMetode(m.metode_id)"
      >
        {{ m.metode_nama }} <span class="pk-tab-count">{{ metodeCounts[m.metode_id] ?? 0 }}</span>
      </button>
    </nav>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-box" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Paket</span>
          <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-wallet" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total HPS</span>
          <strong class="pl-kpi-value">{{ compactRupiah(totalHps) }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-spinner" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Sedang Berjalan</span>
          <strong class="pl-kpi-value">{{ jumlahBerjalan }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-file" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Draft</span>
          <strong class="pl-kpi-value">{{ jumlahDraft }}</strong>
        </div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
        <label for="pk-f-jabatan">Jabatan aktif</label>
        <Select
          id="pk-f-jabatan"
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
        <label for="pk-f-tahun">Tahun</label>
        <Select id="pk-f-tahun" v-model="filterTahun" :options="tahunSelect" option-label="label" option-value="value" size="small" placeholder="Semua Tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pk-f-unit">Unit</label>
        <Select id="pk-f-unit" v-model="filterUnit" :options="unitSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Unit" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pk-f-status">Status</label>
        <Select id="pk-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pk-f-umum">Pengumuman</label>
        <Select id="pk-f-umum" v-model="filterPengumuman" :options="pengumumanSelect" option-label="label" option-value="value" size="small" placeholder="Semua Pengumuman" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari judul atau kode..." aria-label="Cari judul atau kode paket" @keydown="onSearchKeydown" />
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
          data-key="paket_id"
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
              <p>Belum ada paket pengadaan untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="judul" header="Paket" sortable style="min-width: 15rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)">
                <RefHighlightText :text="data.paket_judul" :keyword="appliedKeyword" />
              </button>
              <span v-if="data.paket_kode" class="pl-sub">
                <RefHighlightText :text="data.paket_kode" :keyword="appliedKeyword" />
                <template v-if="Number(data.paket_tender_ke) > 1"> • Tender ke-{{ data.paket_tender_ke }}</template>
              </span>
            </template>
          </Column>
          <Column field="metode" header="Unit / Metode" sortable style="min-width: 11rem">
            <template #body="{ data }">
              {{ data.unit_nama || '—' }}
              <span class="pl-sub">{{ data.metode_nama || '—' }}</span>
            </template>
          </Column>
          <Column field="periode" header="Periode" sortable style="min-width: 11rem">
            <template #body="{ data }">{{ periodeText(data) }}</template>
          </Column>
          <Column field="hps" header="HPS / Pagu" sortable style="min-width: 9rem">
            <template #body="{ data }">
              <strong>{{ money(data.paket_hps) }}</strong>
              <span class="pl-sub">Pagu {{ money(data.paket_pagu) }}</span>
            </template>
          </Column>
          <Column header="Tahap Aktif" style="min-width: 9rem">
            <template #body="{ data }">{{ data.tahap_aktif || '—' }}</template>
          </Column>
          <Column header="Progress" style="width: 6rem">
            <template #body="{ data }">
              <ProgressDonut :done="Number(data.tahap_selesai ?? 0)" :total="Number(data.tahap_total ?? 0)" />
            </template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }"><RefStatusTag :status="data.paket_status" /></template>
          </Column>
          <Column header="Pengumuman" style="min-width: 8rem">
            <template #body="{ data }">
              {{ data.paket_tanggal_publish ? formatDate(data.paket_tanggal_publish, 'DM3Y') : 'Belum' }}
            </template>
          </Column>
          <Column header="Aksi" style="width: 11rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail paket" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canOpenProcess && data.paket_status !== 'draft'"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Buka proses pengadaan"
                  @click="openProcurementProcess(data)"
                >
                  <i class="pi pi-play-circle" aria-hidden="true"></i>
                </button>
                <button v-if="canUpdate && canEditStatus(data.paket_status)" type="button" class="pl-icon-btn" aria-label="Ubah paket" @click="emit('edit', data)">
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
