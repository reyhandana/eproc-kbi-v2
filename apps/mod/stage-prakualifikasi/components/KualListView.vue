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
import { useRbac } from '@/composables/useRbac';
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { HASIL, KODE, KODE_LABEL, LIST_STATUS, LIST_STATUS_ORDER, canSetupRow, canUnggah, listStatusKey } from './kualStatus.js';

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
const emit = defineEmits(['view', 'edit', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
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
/** Panitia: boleh mengatur penilaian; penyedia: boleh mengunggah dokumen. */
const canAtur = computed(() => can(`${KODE}_upsert`));
const canUnggahDok = computed(() => can(`${KODE}_dokumen_upload`));
/** Penyedia: halaman hanya menampilkan paket yang diikuti dan hasil miliknya. */
const isPenyedia = computed(() => peran.value === 'penyedia');

/** Opsi Select tahun + "Semua Tahun". */
const tahunOptions = computed(() => [{ label: 'Semua Tahun', value: 0 }, ...tahunList.value.map((t) => ({ label: String(t), value: t }))]);
/** Opsi Select status + "Semua Status". */
const statusSelect = computed(() => [{ label: 'Semua Status', value: '' }, ...LIST_STATUS_ORDER.map((s) => ({ label: LIST_STATUS[s].label, value: s }))]);

/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahBelum = computed(() => Number(statusCounts.value.belum ?? 0));
const jumlahBerjalan = computed(() => Number(statusCounts.value.berjalan ?? 0));
const jumlahSelesai = computed(() => Number(statusCounts.value.selesai ?? 0));
/** Label aksi cepat sesuai peran. */
const aksiLabel = computed(() => (isPenyedia.value ? 'Unggah dokumen' : 'Atur penilaian'));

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

// Buka kertas kerja pengadaan paket dari baris daftar.
const { openProcurementProcess } = useProcurementProcess(props.moduleId);

/** Item menu kebab untuk baris aktif. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [{ label: 'Lihat detail', icon: 'pi pi-eye', command: () => emit('view', r) }];
  if (r.paket_id) {
    items.push({ label: 'Buka kertas kerja', icon: 'pi pi-play-circle', command: () => openProcurementProcess(r) });
  }
  if (aksiTersedia(r)) {
    items.push({ label: aksiLabel.value, icon: isPenyedia.value ? 'pi pi-upload' : 'pi pi-cog', command: () => emit('edit', r) });
  }
  return items;
});

// ============================================================
// HELPERS
// ============================================================
/** Aksi cepat tersedia: panitia bila boleh mengatur; penyedia saat penilaian berjalan. */
function aksiTersedia(row) {
  return isPenyedia.value ? canUnggahDok.value && canUnggah(row.kualifikasi_status) : canAtur.value && canSetupRow(row.paket_status, row.kualifikasi_status);
}

/** Rentang waktu penilaian atau strip. */
function rentangText(row) {
  return tglRange(row.kualifikasi_mulai, row.kualifikasi_selesai);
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
  if (!can(`${KODE}_list`)) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, KODE, 'list', {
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
    const res = await module(props.moduleId, KODE, 'list', { page: 1, limit: 200, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode paket', 'Paket', 'Nomor', 'Ambang lulus', 'Mulai', 'Selesai', 'Lolos', 'Tidak lolos', 'Menunggu', 'Status'];
    const lines = data.map((r) =>
      [
        r.paket_kode,
        r.paket_judul,
        r.kualifikasi_nomor,
        r.kualifikasi_passing_grade,
        ((r.kualifikasi_mulai && tgl(r.kualifikasi_mulai) !== '—') ? tgl(r.kualifikasi_mulai) : ''),
        ((r.kualifikasi_selesai && tgl(r.kualifikasi_selesai) !== '—') ? tgl(r.kualifikasi_selesai) : ''),
        r.jumlah_lolos,
        r.jumlah_gugur,
        r.jumlah_menunggu,
        LIST_STATUS[listStatusKey(r.kualifikasi_status)].label,
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${KODE}.csv`;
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
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-cog" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Belum Diatur</span><strong class="pl-kpi-value">{{ jumlahBelum }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-play-circle" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Penilaian Berjalan</span><strong class="pl-kpi-value">{{ jumlahBerjalan }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Selesai</span><strong class="pl-kpi-value">{{ jumlahSelesai }}</strong></div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="kq-f-tahun">Tahun</label>
        <Select id="kq-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="kq-f-status">Status</label>
        <Select id="kq-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari paket, kode, atau nomor..." aria-label="Cari paket, kode, atau nomor" @keydown="onSearchKeydown" />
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
              <p>{{ isPenyedia ? 'Belum ada penilaian kualifikasi untuk paket yang Anda ikuti.' : 'Belum ada paket pada tahap kualifikasi untuk filter ini.' }}</p>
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
                <button type="button" class="pl-link" @click="emit('view', data)">
                  <RefHighlightText :text="data.paket_judul || '—'" :keyword="appliedKeyword" />
                </button>
                <span class="pl-sub">
                  <RefHighlightText :text="data.paket_kode || '—'" :keyword="appliedKeyword" />
                  <template v-if="data.tahun_anggaran"> · {{ data.tahun_anggaran }}</template>
                </span>
              </div>
            </template>
          </Column>
          <Column field="mulai" header="Penilaian" sortable style="min-width: 13rem">
            <template #body="{ data }">
              <template v-if="data.kualifikasi_id">
                {{ data.kualifikasi_nomor }}
                <span class="pl-sub">Ambang lulus {{ Number(data.kualifikasi_passing_grade) }} · {{ rentangText(data) }}</span>
              </template>
              <template v-else>—</template>
            </template>
          </Column>
          <Column :header="isPenyedia ? 'Hasil Saya' : 'Penyedia'" style="min-width: 11rem">
            <template #body="{ data }">
              <template v-if="isPenyedia">
                <span v-if="data.saya_hasil" class="drc-status-tag" :class="`drc-status-tag--${HASIL[data.saya_hasil].tone}`">{{ HASIL[data.saya_hasil].label }}</span>
                <template v-else>Belum diputuskan</template>
              </template>
              <template v-else-if="data.kualifikasi_id">
                <strong>{{ data.jumlah_lolos }}</strong> lolos · <strong>{{ data.jumlah_gugur }}</strong> tidak lolos
                <span v-if="data.jumlah_menunggu > 0" class="pl-sub">{{ data.jumlah_menunggu }} menunggu keputusan</span>
              </template>
              <template v-else>—</template>
            </template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }"><RefStatusTag :status="data.kualifikasi_status" /></template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail kualifikasi" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button v-if="aksiTersedia(data)" type="button" class="pl-icon-btn" :aria-label="aksiLabel" @click="emit('edit', data)">
                  <i :class="isPenyedia ? 'pi pi-upload' : 'pi pi-cog'" aria-hidden="true"></i>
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
