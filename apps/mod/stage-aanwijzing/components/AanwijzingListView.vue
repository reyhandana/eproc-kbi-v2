<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import { useStageAanwijzingEdit } from '@/composables/useStageAanwijzingEdit';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { LIST_STATUS, LIST_STATUS_ORDER, METODE_LABEL, canSetupRow, listStatusKey } from './aanwijzingStatus.js';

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
  /** Paket yang difilter otomatis saat dibuka dari detail paket (opsional). */
  paketId: { type: String, default: '' },
});
const emit = defineEmits(['error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can, canModule } = useRbac(props.moduleId);
const toast = useToast();
const { formatUserFacingError, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris daftar halaman ini. */
const rows = ref([]);
/** Total baris sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter tahun anggaran (0 = semua) dan status ('' = semua). */
const filterTahun = ref(0);
const filterStatus = ref('');
/** Ringkasan server: jumlah per status, tahun tersedia, peran pemanggil. */
const statusCounts = ref({});
const tahunList = ref([]);
const peran = ref('panitia');
/** Urutan kolom (lazy): kunci whitelist server + arah PrimeVue (1 asc, -1 desc). */
const sortField = ref(null);
const sortOrder = ref(null);
/** Menu aksi lain (kebab) + baris aktifnya. */
const rowMenuRef = ref(null);
const menuRow = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Izin tombol. */
const canUpdate = computed(() => canModule('stage-aanwijzing-edit'));
/** Penyedia: halaman hanya menampilkan aanwijzing paket yang diikuti. */
const isPenyedia = computed(() => peran.value === 'penyedia');

/** Opsi Select tahun + "Semua Tahun". */
const tahunOptions = computed(() => [{ label: 'Semua Tahun', value: 0 }, ...tahunList.value.map((t) => ({ label: String(t), value: t }))]);
/** Opsi Select status + "Semua Status". */
const statusSelect = computed(() => [{ label: 'Semua Status', value: '' }, ...LIST_STATUS_ORDER.map((s) => ({ label: LIST_STATUS[s].label, value: s }))]);

/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahBelum = computed(() => Number(statusCounts.value.belum ?? 0));
const jumlahBerjalan = computed(() => Number(statusCounts.value.dijadwalkan ?? 0) + Number(statusCounts.value.berlangsung ?? 0));
const jumlahSelesai = computed(() => Number(statusCounts.value.selesai ?? 0));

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
const rangeText = computed(() => (total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`));

/** Nomor urut baris (lintas halaman). */
function rowNo(index) {
  return first.value + index + 1;
}

/** Format tanggal singkat (DM3Y); kosong/invalid → em dash. */
function tgl(v, fmt = 'DM3Y') {
  if (v == null || v === '') return '—';
  const s = formatDate(v, fmt);
  if (!s || s === 'invalid date') return '—';
  return s;
}

/** Rentang dua tanggal. */
function tglRange(a, b, fmt = 'DM3Y') {
  const x = tgl(a, fmt);
  const y = tgl(b, fmt);
  if (x === '—' && y === '—') return '—';
  if (x === '—') return y;
  if (y === '—') return x;
  return `${x} – ${y}`;
}

/** Opsi rows-per-page (angka). */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

// Buka kertas kerja pengadaan paket dan form setup jadwal (dialog) dari baris daftar.
const { openProcurementProcess } = useProcurementProcess(props.moduleId);
const { openStageAanwijzingEdit } = useStageAanwijzingEdit(props.moduleId);

/** Buka form setup jadwal aanwijzing untuk baris. */
function openSetup(r) {
  openStageAanwijzingEdit({
    paket_id: r.paket_id,
    paket_tahap_id: r.paket_tahap_id,
    paket_kode: r.paket_kode,
    paket_judul: r.paket_judul,
  });
}

/** Item menu kebab untuk baris aktif. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (r.paket_id) {
    items.push({ label: 'Buka kertas kerja', icon: 'pi pi-play-circle', command: () => openProcurementProcess(r) });
  }
  if (canUpdate.value && canSetupRow(r.paket_status, r.aanwijzing_status)) {
    items.push({ label: r.aanwijzing_id ? 'Ubah jadwal' : 'Atur jadwal', icon: 'pi pi-calendar-plus', command: () => openSetup(r) });
  }
  return items;
});

// ============================================================
// HELPERS
// ============================================================
/** Waktu pelaksanaan "15 Okt 2026 09.00" atau strip. */
function waktuText(row) {
  return tgl(row.aanwijzing_mulai);
}

/** Jam mulai (HH.mm) atau kosong. */
function jamText(row) {
  const s = tgl(row.aanwijzing_mulai, 'JAM'); return s === '—' ? '' : s;
}

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  return {
    tahun: filterTahun.value || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('aanwijzing_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'aanwijzing', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    tahunList.value = res.summary?.tahun_options ?? [];
    peran.value = res.summary?.peran ?? 'panitia';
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

/** Buka menu aksi lain untuk satu baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Ekspor CSV seluruh daftar sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'aanwijzing', 'list', { page: 1, limit: 200, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode paket', 'Paket', 'Nomor', 'Waktu', 'Metode', 'Lokasi', 'Hadir', 'Peserta', 'Pertanyaan', 'Status'];
    const lines = data.map((r) =>
      [
        r.paket_kode,
        r.paket_judul,
        r.aanwijzing_nomor,
        ((r.aanwijzing_mulai && tgl(r.aanwijzing_mulai, 'DM3Y_JAM') !== '—') ? tgl(r.aanwijzing_mulai, 'DM3Y_JAM') : ''),
        METODE_LABEL[r.aanwijzing_metode] || '',
        r.aanwijzing_lokasi,
        r.jumlah_hadir,
        r.jumlah_peserta,
        r.jumlah_pertanyaan,
        LIST_STATUS[listStatusKey(r.aanwijzing_status)].label,
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aanwijzing.csv';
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
/** Muat ulang setelah form setup jadwal menyimpan. */
function onSetupSaved() {
  void loadRows();
}
onMounted(() => {
  void loadRows();
  window.addEventListener('fw:aanwijzing-saved', onSetupSaved);
});
onUnmounted(() => window.removeEventListener('fw:aanwijzing-saved', onSetupSaved));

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
        <Button severity="secondary" outlined size="small" class="pl-export" :loading="exporting" @click="exportCsv">
          <template #default>
            <i class="pi pi-download" aria-hidden="true"></i>
            <span>Export CSV</span>
          </template>
        </Button>
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" class="pl-refresh" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Total Paket</span><strong class="pl-kpi-value">{{ jumlahTotal }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-calendar-plus" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Belum Dijadwalkan</span><strong class="pl-kpi-value">{{ jumlahBelum }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-comments" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Dijadwalkan / Berlangsung</span><strong class="pl-kpi-value">{{ jumlahBerjalan }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Selesai</span><strong class="pl-kpi-value">{{ jumlahSelesai }}</strong></div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="aw-f-tahun">Tahun</label>
        <Select id="aw-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="aw-f-status">Status</label>
        <Select id="aw-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari paket, nomor, atau lokasi..." aria-label="Cari paket, nomor, atau lokasi" @keydown="onSearchKeydown" />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <!-- ── Tabel ── -->
    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable :value="rows" :loading="loading" data-key="paket_tahap_id" lazy removable-sort :sort-field="sortField" :sort-order="sortOrder" class="pl-table" scrollable scroll-height="flex" @sort="onSort">
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>{{ isPenyedia ? 'Belum ada aanwijzing untuk paket yang Anda ikuti.' : 'Belum ada paket pada tahap aanwijzing untuk filter ini.' }}</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="paket" header="Paket" sortable style="min-width: 15rem">
            <template #body="{ data }">
              <div class="pl-paket-cell">
                <button type="button" class="pl-link" @click="openProcurementProcess(data)">
                  <RefHighlightText :text="data.paket_judul || '—'" :keyword="appliedKeyword" />
                </button>
                <span class="pl-sub">
                  <RefHighlightText :text="data.paket_kode || '—'" :keyword="appliedKeyword" />
                  <template v-if="data.tahun_anggaran"> · {{ data.tahun_anggaran }}</template>
                </span>
              </div>
            </template>
          </Column>
          <Column field="jadwal" header="Jadwal" sortable style="min-width: 12rem">
            <template #body="{ data }">
              {{ waktuText(data) }}<span v-if="jamText(data)"> · {{ jamText(data) }}</span>
              <span class="pl-sub">{{ METODE_LABEL[data.aanwijzing_metode] || '—' }}<template v-if="data.aanwijzing_lokasi"> · <RefHighlightText :text="data.aanwijzing_lokasi" :keyword="appliedKeyword" /></template></span>
            </template>
          </Column>
          <Column header="Peserta" style="min-width: 10rem">
            <template #body="{ data }">
              <template v-if="data.aanwijzing_id">
                <strong>{{ data.jumlah_hadir }}</strong> / {{ data.jumlah_peserta }} hadir
                <span class="pl-sub">{{ data.jumlah_pertanyaan }} pertanyaan<template v-if="data.belum_dijawab > 0"> ({{ data.belum_dijawab }} belum dijawab)</template></span>
              </template>
              <template v-else>—</template>
            </template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }"><RefStatusTag :status="data.aanwijzing_status" /></template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Buka kertas kerja aanwijzing" @click="openProcurementProcess(data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button v-if="canUpdate && canSetupRow(data.paket_status, data.aanwijzing_status)" type="button" class="pl-icon-btn" :aria-label="data.aanwijzing_id ? 'Ubah jadwal aanwijzing' : 'Atur jadwal aanwijzing'" @click="openSetup(data)">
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
          <button v-for="p in pageNumbers" :key="p" type="button" class="pl-page-btn" :class="{ 'pl-page-btn--on': p === currentPage }" :aria-current="p === currentPage ? 'page' : undefined" @click="goPage(p)">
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
