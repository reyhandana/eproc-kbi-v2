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
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';
import {
  canCancelStatus,
  canDeleteStatus,
  canEditPublishedStatus,
  canEditStatus,
  canPublishStatus,
  canSubmitStatus,
  isPublishScheduled,
  POLA_LABEL,
  STATUS_ORDER,
  statusLabel,
} from './procReqStatus.js';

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
const emit = defineEmits(['add', 'view', 'edit', 'submit', 'publish', 'delete', 'cancel', 'error']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini & form + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
/** Izin form ubah (modul procurement-paket-edit). */
const { can: canEntry } = useRbac('procurement-paket-edit');
const toast = useToast();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris ProcReq halaman ini. */
const rows = ref([]);
/** Total ProcReq sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter: tahun, pola, metode, status ('' = semua). */
const filterTahun = ref('');
const filterPola = ref('');
const filterMetode = ref('');
const filterStatus = ref('');
/** Ringkasan server: jumlah per status, total HPS, opsi filter. */
const statusCounts = ref({});
const totalHps = ref(0);
const tahunList = ref([]);
const metodeList = ref([]);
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
/** Izin tombol. */
const canInsert = computed(() => canEntry('proc_req_insert'));
const canUpdate = computed(() => canEntry('proc_req_update'));
/** Superadmin: ubah paket yang sudah diumumkan. */
const canUpdatePublished = computed(() => canEntry('proc_req_update_published'));
const canSubmit = computed(() => can('proc_req_submit'));
const canPublish = computed(() => can('proc_req_publish'));
const canDelete = computed(() => can('proc_req_delete'));
const canCancel = computed(() => can('proc_req_cancel'));

/** Tombol ubah tampil untuk user atau superadmin (published). */
function showEditFor(row) {
  const st = row?.proc_req_status;
  if (canUpdate.value && canEditStatus(st)) return true;
  if (canUpdatePublished.value && canEditPublishedStatus(st)) return true;
  return false;
}

/** Opsi Select dengan pilihan "Semua". */
const tahunSelect = computed(() => [
  { label: 'Semua Tahun', value: '' },
  ...tahunList.value.map((t) => ({ label: String(t), value: t })),
]);
const polaSelect = computed(() => [
  { label: 'Semua Pola', value: '' },
  ...Object.entries(POLA_LABEL).map(([value, label]) => ({ label, value })),
]);
const metodeSelect = computed(() => [
  { label: 'Semua Metode', value: '' },
  ...metodeList.value.map((m) => ({ label: m.metode_nama, value: m.metode_id })),
]);
const statusSelect = computed(() => [
  { label: 'Semua Status', value: '' },
  ...STATUS_ORDER.map((s) => ({ label: statusLabel(s), value: s })),
]);

/** Kartu ringkasan. */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahDisetujui = computed(() => Number(statusCounts.value.disetujui ?? 0) + Number(statusCounts.value.menjadi_paket ?? 0));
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
  if (showEditFor(r)) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => emit('edit', r) });
  }
  if (canSubmit.value && canSubmitStatus(r.proc_req_status)) {
    items.push({ label: 'Ajukan persetujuan', icon: 'pi pi-send', command: () => emit('submit', r) });
  }
  if (canPublish.value && canPublishStatus(r.proc_req_status)) {
    items.push({
      label: isPublishScheduled(r) ? 'Ubah jadwal pengumuman' : 'Umumkan paket',
      icon: 'pi pi-megaphone',
      command: () => emit('publish', r),
    });
  }
  if (canCancel.value && canCancelStatus(r.proc_req_status)) {
    items.push({ label: 'Batalkan', icon: 'pi pi-ban', command: () => emit('cancel', r) });
  }
  if (canDelete.value && canDeleteStatus(r.proc_req_status)) {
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

/** Rupiah ringkas untuk kartu: Rp18,75 M / Rp850 Jt / Rp1,2 T. */
function compactRupiah(v) {
  const n = Number(v ?? 0);
  const fmt = (x) => x.toLocaleString('id-ID', { maximumFractionDigits: 2 });
  if (n >= 1e12) return `Rp${fmt(n / 1e12)} T`;
  if (n >= 1e9) return `Rp${fmt(n / 1e9)} M`;
  if (n >= 1e6) return `Rp${fmt(n / 1e6)} Jt`;
  return formatRupiah(n);
}

/** Daftar sumber (nomor PR + kode RUP); API mengirim tiap kelompok sebagai teks dipisah koma. */
function sumberList(row) {
  return [row.sumber_pr, row.sumber_rup]
    .filter(Boolean)
    .flatMap((v) => String(v).split(','))
    .map((v) => v.trim())
    .filter(Boolean);
}

/** Sumber ringkas satu baris (untuk ekspor CSV). */
function sumberText(row) {
  return sumberList(row).join(' • ') || '—';
}

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  return {
    tahun: filterTahun.value || undefined,
    pola: filterPola.value || undefined,
    metode_id: filterMetode.value || undefined,
    status: filterStatus.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar ProcReq sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'proc_req', 'list', {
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

/** Ekspor CSV seluruh ProcReq sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'proc_req', 'list', { page: 1, limit: 1000, ...filterParams() });
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Nomor', 'Judul', 'Metode', 'Sumber', 'Tanggal', 'HPS', 'Status'];
    const lines = data.map((r) =>
      [
        r.proc_req_nomor,
        r.proc_req_judul,
        r.metode_nama,
        sumberText(r),
        r.created_at ? String(r.created_at).slice(0, 10) : '',
        r.hps,
        statusLabel(r.proc_req_status),
      ]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`﻿${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `procurement-request-${filterTahun.value || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} Procurement Request diekspor.`);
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

    <!-- ── Judul + aksi utama ── -->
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
        <Button v-if="canInsert" label="Buat Paket" icon="pi pi-plus" icon-pos="left" size="small" class="pl-add" @click="emit('add')" />
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Procurement Request</span>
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
      <div class="pl-filter">
        <label for="pl-f-tahun">Tahun</label>
        <Select id="pl-f-tahun" v-model="filterTahun" :options="tahunSelect" option-label="label" option-value="value" size="small" placeholder="Semua Tahun" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pl-f-pola">Pola</label>
        <Select id="pl-f-pola" v-model="filterPola" :options="polaSelect" option-label="label" option-value="value" size="small" placeholder="Semua Pola" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pl-f-metode">Metode</label>
        <Select id="pl-f-metode" v-model="filterMetode" :options="metodeSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Metode" class="w-full" @change="applyFilters" />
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
          placeholder="Cari judul atau nomor..."
          aria-label="Cari judul atau nomor Procurement Request"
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
          data-key="proc_req_id"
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
              <p>Belum ada Procurement Request untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="judul" header="Procurement Request" sortable style="min-width: 15rem">
            <template #body="{ data }">
              <button type="button" class="pl-link" @click="emit('view', data)">
                <RefHighlightText :text="data.proc_req_judul" :keyword="appliedKeyword" />
              </button>
              <span v-if="data.proc_req_nomor" class="pl-sub">
                <RefHighlightText :text="data.proc_req_nomor" :keyword="appliedKeyword" />
              </span>
            </template>
          </Column>
          <Column field="metode" header="Metode" sortable style="min-width: 10rem">
            <template #body="{ data }">
              {{ data.metode_nama || '—' }}
              <span class="pl-sub">
                {{
                  [
                    data.unit_nama,
                    `${data.jumlah_item ?? 0} item`,
                    String(data.struktur_lingkup ?? '') === 'multi' ? 'Multi lingkup' : null,
                  ]
                    .filter(Boolean)
                    .join(' • ')
                }}
              </span>
            </template>
          </Column>
          <Column header="Sumber" style="min-width: 11rem">
            <template #body="{ data }">
              <ul v-if="sumberList(data).length > 1" class="pl-src-list">
                <li v-for="src in sumberList(data)" :key="src">{{ src }}</li>
              </ul>
              <span v-else class="pl-clip">{{ sumberList(data)[0] || '—' }}</span>
            </template>
          </Column>
          <Column field="tanggal" header="Tanggal" sortable style="min-width: 8rem">
            <template #body="{ data }">{{ data.created_at ? formatDate(data.created_at, 'DM3Y') : '—' }}</template>
          </Column>
          <Column field="hps" header="HPS" sortable style="min-width: 9rem">
            <template #body="{ data }"><strong>{{ money(data.hps) }}</strong></template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10rem">
            <template #body="{ data }">
              <div class="pl-status-cell">
                <RefStatusTag :status="data.proc_req_status" />
                <span v-if="isPublishScheduled(data)" class="pl-sub">Terjadwal {{ formatDate(data.tgl_publish, 'DM3Y') }} {{ formatDate(data.tgl_publish, 'JAM') }}</span>
              </div>
            </template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail Procurement Request" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button
                  v-if="showEditFor(data)"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah paket pengadaan"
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
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> Procurement Request</span>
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
