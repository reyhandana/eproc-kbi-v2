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
import { useStageBeautyContestBa } from '@/composables/useStageBeautyContestBa';
import { useStageBeautyContestEdit } from '@/composables/useStageBeautyContestEdit';
import { useStageBeautyContestProcess } from '@/composables/useStageBeautyContestProcess';
import { useStageBeautyContestView } from '@/composables/useStageBeautyContestView';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import BcPaparanDialog from './BcPaparanDialog.vue';
import BcPresensiFormDialog from './BcPresensiFormDialog.vue';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import { LIST_STATUS, LIST_STATUS_ORDER, METODE_LABEL, PRESENSI_LABEL, canKehadiranRow, canSetupRow, listStatusKey } from './bcStatus.js';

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
const { module, moduleWithFiles } = useApi();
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
/** Dialog kehadiran penyedia: tampil, baris aktif, sedang simpan/unggah, galat, ref dialog. */
const showPresensi = ref(false);
const presensiRow = ref(null);
const saving = ref(false);
const uploadingBukti = ref(false);
const dlgError = ref('');
const presensiRef = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Izin tombol. */
/** Penyedia mengirim kehadiran sesinya sendiri. */
const canPresensi = computed(() => can('beauty_contest_presensi_set'));
/** Penyedia: halaman hanya menampilkan beauty contest paket yang diikuti. */
const isPenyedia = computed(() => peran.value === 'penyedia');

/** Opsi Select tahun + "Semua Tahun". */
const tahunOptions = computed(() => [{ label: 'Semua Tahun', value: 0 }, ...tahunList.value.map((t) => ({ label: String(t), value: t }))]);
/** Opsi Select status + "Semua Status". */
const statusSelect = computed(() => [{ label: 'Semua Status', value: '' }, ...LIST_STATUS_ORDER.map((s) => ({ label: LIST_STATUS[s].label, value: s }))]);

/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahDijadwalkan = computed(() => Number(statusCounts.value.dijadwalkan ?? 0));
const jumlahBerjalan = computed(() => Number(statusCounts.value.berlangsung ?? 0));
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

// Buka kertas kerja pengadaan paket dari baris daftar.
const { openProcurementProcess } = useProcurementProcess(props.moduleId);
// Modul turunan: setup sesi, ruang kerja, berita acara, detail riwayat.
const { openStageBeautyContestEdit } = useStageBeautyContestEdit(props.moduleId);
const { openStageBeautyContestProcess } = useStageBeautyContestProcess(props.moduleId);
const { openStageBeautyContestBa } = useStageBeautyContestBa(props.moduleId);
const { openStageBeautyContestView } = useStageBeautyContestView(props.moduleId);

/** Konteks paket/tahap/sesi baris untuk modul turunan. */
function rowCtx(r) {
  return { beauty_contest_sesi_id: r.beauty_contest_sesi_id, paket_id: r.paket_id, paket_tahap_id: r.paket_tahap_id, paket_kode: r.paket_kode, paket_judul: r.paket_judul };
}

/** Item menu kebab untuk baris aktif. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (!isPenyedia.value && canModule('stage-beauty-contest-view')) {
    items.push({ label: 'Lihat detail', icon: 'pi pi-eye', command: () => openStageBeautyContestView(rowCtx(r)) });
  }
  if (r.paket_id && !isPenyedia.value) {
    items.push({ label: 'Buka kertas kerja', icon: 'pi pi-play-circle', command: () => openProcurementProcess(r) });
  }
  if (!isPenyedia.value && canSetupRow(r.paket_status, r.sesi_status)) {
    if (canModule('stage-beauty-contest-edit')) items.push({ label: 'Ubah jadwal', icon: 'pi pi-calendar-plus', command: () => openStageBeautyContestEdit(rowCtx(r)) });
    if (canModule('stage-beauty-contest-process')) items.push({ label: 'Ruang kerja', icon: 'pi pi-desktop', command: () => openStageBeautyContestProcess(rowCtx(r)) });
  }
  if (!isPenyedia.value && ['berlangsung', 'selesai'].includes(r.sesi_status) && canModule('stage-beauty-contest-ba')) {
    items.push({ label: 'Berita acara', icon: 'pi pi-file-edit', command: () => openStageBeautyContestBa(rowCtx(r)) });
  }
  return items;
});

// ============================================================
// HELPERS
// ============================================================
/** Waktu pelaksanaan "15 Okt 2026 09.00" atau strip. */
function waktuText(row) {
  return tgl(row.sesi_mulai);
}

/** Jam mulai (HH.mm) atau kosong. */
function jamText(row) {
  const s = tgl(row.sesi_mulai, 'JAM'); return s === '—' ? '' : s;
}

/** Dialog bahan paparan (penyedia, sesi E-Beauty Contest): visibilitas + baris terpilih. */
const showPaparan = ref(false);
const paparanRow = ref(null);

/** Penyedia boleh mengelola bahan paparan pada sesi E-Beauty Contest yang masih aktif. */
function canPaparanRow(row) {
  return isPenyedia.value && row.sesi_metode === 'hybrid' && canKehadiranRow(row.sesi_status) && can('beauty_contest_berkas_upload');
}

/** Buka dialog bahan paparan. */
function openPaparan(row) {
  paparanRow.value = row;
  showPaparan.value = true;
}

/** Buka dialog kirim kehadiran (penyedia). */
function openPresensi(row) {
  presensiRow.value = row;
  dlgError.value = '';
  showPresensi.value = true;
}

/** Unggah bukti kehadiran lalu teruskan URL ke dialog. */
async function uploadBukti(file) {
  uploadingBukti.value = true;
  try {
    const res = await moduleWithFiles(props.moduleId, 'beauty_contest', 'berkas_upload', { beauty_contest_sesi_id: presensiRow.value?.beauty_contest_sesi_id, untuk: 'bukti' }, { file });
    const r = res?.result?.result ?? res?.result ?? res;
    presensiRef.value?.setBukti(String(r?.url ?? ''), file.size);
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    uploadingBukti.value = false;
  }
}

/** Simpan kehadiran penyedia untuk sesi aktif. */
async function savePresensi(values) {
  saving.value = true;
  dlgError.value = '';
  try {
    const res = await module(props.moduleId, 'beauty_contest', 'presensi_set', {
      beauty_contest_sesi_id: presensiRow.value?.beauty_contest_sesi_id,
      keterangan: values.keterangan?.value ?? values.keterangan,
      bukti_url: values.bukti_url?.value ?? values.bukti_url,
    });
    toast.success(res?.message || 'Kehadiran terkirim');
    showPresensi.value = false;
    await loadRows();
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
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
  if (!can('beauty_contest_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'beauty_contest', 'list', {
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
    const res = await module(props.moduleId, 'beauty_contest', 'list', { page: 1, limit: 200, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode paket', 'Paket', 'Penyedia', 'Nomor', 'Waktu', 'Metode', 'Lokasi', 'Kehadiran', 'Skor', 'Status'];
    const lines = data.map((r) =>
      [
        r.paket_kode,
        r.paket_judul,
        r.vendor_nama,
        r.sesi_nomor,
        ((r.sesi_mulai && tgl(r.sesi_mulai, 'DM3Y_JAM') !== '—') ? tgl(r.sesi_mulai, 'DM3Y_JAM') : ''),
        METODE_LABEL[r.sesi_metode] || '',
        r.sesi_lokasi,
        PRESENSI_LABEL[r.presensi_status] || '',
        r.skor,
                LIST_STATUS[listStatusKey(r.sesi_status)].label,
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'beauty-contest.csv';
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
        <div><span class="pl-kpi-label">Total Sesi</span><strong class="pl-kpi-value">{{ jumlahTotal }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-calendar-plus" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Dijadwalkan</span><strong class="pl-kpi-value">{{ jumlahDijadwalkan }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-comments" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Berlangsung</span><strong class="pl-kpi-value">{{ jumlahBerjalan }}</strong></div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div><span class="pl-kpi-label">Selesai</span><strong class="pl-kpi-value">{{ jumlahSelesai }}</strong></div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div class="pl-filter">
        <label for="bc-f-tahun">Tahun</label>
        <Select id="bc-f-tahun" v-model="filterTahun" :options="tahunOptions" option-label="label" option-value="value" size="small" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="bc-f-status">Status</label>
        <Select id="bc-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua Status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input v-model="keyword" type="text" placeholder="Cari paket, penyedia, atau nomor sesi..." aria-label="Cari paket, penyedia, atau nomor sesi" @keydown="onSearchKeydown" />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
    </section>

    <!-- ── Tabel ── -->
    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable :value="rows" :loading="loading" data-key="beauty_contest_sesi_id" lazy removable-sort :sort-field="sortField" :sort-order="sortOrder" class="pl-table" scrollable scroll-height="flex" @sort="onSort">
          <template #empty>
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>{{ isPenyedia ? 'Belum ada sesi beauty contest untuk Anda.' : 'Belum ada sesi beauty contest untuk filter ini.' }}</p>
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
                <button type="button" class="pl-link" :disabled="isPenyedia || !canModule('stage-beauty-contest-view')" @click="openStageBeautyContestView(rowCtx(data))">
                  <RefHighlightText :text="data.paket_judul || '—'" :keyword="appliedKeyword" />
                </button>
                <span class="pl-sub">
                  <RefHighlightText :text="data.paket_kode || '—'" :keyword="appliedKeyword" />
                  <template v-if="data.tahun_anggaran"> · {{ data.tahun_anggaran }}</template>
                </span>
              </div>
            </template>
          </Column>
          <Column field="vendor" header="Penyedia" sortable style="min-width: 12rem">
            <template #body="{ data }">
              <RefHighlightText :text="data.vendor_nama || '—'" :keyword="appliedKeyword" />
              <span v-if="data.sesi_nomor" class="pl-sub"><RefHighlightText :text="data.sesi_nomor" :keyword="appliedKeyword" /></span>
            </template>
          </Column>
          <Column field="mulai" header="Jadwal" sortable style="min-width: 12rem">
            <template #body="{ data }">
              {{ waktuText(data) }}<span v-if="jamText(data)"> · {{ jamText(data) }}</span>
              <span class="pl-sub">{{ METODE_LABEL[data.sesi_metode] || '—' }}<template v-if="data.sesi_lokasi"> · <RefHighlightText :text="data.sesi_lokasi" :keyword="appliedKeyword" /></template></span>
            </template>
          </Column>
          <Column header="Kehadiran / Skor" style="min-width: 10rem">
            <template #body="{ data }">
              {{ PRESENSI_LABEL[data.presensi_status] || 'Belum presensi' }}
              <span v-if="!isPenyedia" class="pl-sub">Skor: {{ data.skor ?? '—' }}</span>
            </template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }"><RefStatusTag :status="data.sesi_status" /></template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button v-if="!isPenyedia && canModule('stage-beauty-contest-view')" type="button" class="pl-icon-btn" aria-label="Lihat detail sesi beauty contest" @click="openStageBeautyContestView(rowCtx(data))">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button v-if="isPenyedia && canPresensi && canKehadiranRow(data.sesi_status)" type="button" class="pl-icon-btn" aria-label="Kirim kehadiran" @click="openPresensi(data)">
                  <i class="pi pi-user-plus" aria-hidden="true"></i>
                </button>
                <button v-if="canPaparanRow(data)" type="button" class="pl-icon-btn" aria-label="Bahan paparan" @click="openPaparan(data)">
                  <i class="pi pi-upload" aria-hidden="true"></i>
                </button>
                <button v-if="!isPenyedia && canModule('stage-beauty-contest-edit') && canSetupRow(data.paket_status, data.sesi_status)" type="button" class="pl-icon-btn" aria-label="Ubah jadwal sesi beauty contest" @click="openStageBeautyContestEdit(rowCtx(data))">
                  <i class="pi pi-pencil" aria-hidden="true"></i>
                </button>
                <button v-if="!isPenyedia" type="button" class="pl-icon-btn" aria-label="Aksi lainnya" aria-haspopup="true" @click="openRowMenu($event, data)">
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
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> sesi</span>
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
  
    <BcPaparanDialog
      v-model:visible="showPaparan"
      :module-id="moduleId"
      :sesi-id="String(paparanRow?.beauty_contest_sesi_id || '')"
      :paket-judul="paparanRow?.paket_judul || ''"
      :editable="paparanRow ? canKehadiranRow(paparanRow.sesi_status) : false"
      :can-delete="can('beauty_contest_berkas_delete')"
    />

    <BcPresensiFormDialog
      ref="presensiRef"
      v-model:visible="showPresensi"
      :value="presensiRow ? { keterangan: presensiRow.presensi_keterangan, bukti_url: presensiRow.presensi_bukti_url } : null"
      :vendor-nama="presensiRow?.vendor_nama || ''"
      :saving="saving"
      :uploading="uploadingBukti"
      :error="dlgError"
      @upload="uploadBukti"
      @invalid="(m) => (dlgError = m)"
      @save="savePresensi"
    />
  </div>
</template>
