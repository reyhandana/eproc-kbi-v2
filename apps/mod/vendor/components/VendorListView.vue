<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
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
import KelengkapanRing from './KelengkapanRing.vue';
import VendorAvatar from './VendorAvatar.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus, STATUS_ORDER, statusLabel } from './vendorStatus.js';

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
  /** Gabungkan user_jabatan_id ke payload API. */
  withWorkContext: { type: Function, default: (p) => p ?? {} },
  /** Tampilkan Select jabatan. */
  needsJabatanPicker: { type: Boolean, default: false },
  /** Opsi Select jabatan. */
  jabatanSelect: { type: Array, default: () => [] },
  /** UUID jabatan aktif. */
  activeUserJabatanId: { type: String, default: '' },
  /** Muat tabel hanya bila konteks jabatan siap (multi-jabatan harus pilih dulu). */
  fetchEnabled: { type: Boolean, default: true },
});
const emit = defineEmits(['add', 'view', 'edit', 'submit', 'delete', 'blast', 'verify-approve', 'verify-reject', 'compliance', 'error', 'jabatan-change']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini & form entry + toast + formatter
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { can: canEntry } = useRbac('vendor-profile-edit');
const toast = useToast();
const { formatUserFacingError } = useUtils();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris vendor halaman ini. */
const rows = ref([]);
/** Total vendor sesuai filter. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Input pencarian + keyword yang sudah diterapkan (highlight). */
const keyword = ref('');
const appliedKeyword = ref('');
/** Filter status dan kategori ('' = semua). */
const filterStatus = ref('');
const filterKategori = ref('');
/** Ringkasan server: jumlah per status dan opsi kategori. */
const statusCounts = ref({});
const kategoriList = ref([]);
/** Model verifikasi aktif tenant (drt_simple | compliance_review | staged_onboarding). */
const verificationModel = ref('drt_simple');
/** Daftar manajemen menyertakan baris pending (bukan staged_onboarding). */
const includesPendingReview = ref(false);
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
const canInsert = computed(() => canEntry('staff_insert'));
const canUpdate = computed(() => canEntry('staff_update'));
const canSubmit = computed(() => can('vendor_submit'));
const canDelete = computed(() => can('vendor_delete'));
const canBlast = computed(() => can('vendor_blast_send'));
const canVerify = computed(() => can('vendor_verify'));
const canCompliance = computed(() => can('vendor_compliance_verify'));

/** Opsi Select status dan kategori dengan pilihan "Semua". */
const statusSelect = computed(() => {
  const order = includesPendingReview.value ? [...STATUS_ORDER, 'pending'] : STATUS_ORDER;
  return [
    { label: 'Semua status', value: '' },
    ...order.map((s) => ({ label: statusLabel(s), value: s })),
  ];
});
const kategoriSelect = computed(() => [
  { label: 'Semua Kategori', value: '' },
  ...kategoriList.value.map((k) => ({ label: k, value: k })),
]);

/** Kartu ringkasan — status operasional (bukan status data verifikasi). */
const jumlahTotal = computed(() => Object.values(statusCounts.value).reduce((a, b) => a + Number(b), 0));
const jumlahAktif = computed(() => Number(statusCounts.value.active ?? 0));
const jumlahBlacklist = computed(() => Number(statusCounts.value.blacklisted ?? 0));
/** Nonaktif = hanya deactivated (draft/pending tidak ada di manajemen). */
const jumlahNonaktif = computed(() => Number(statusCounts.value.deactivated ?? 0));
const jumlahMenunggu = computed(() => Number(statusCounts.value.pending ?? 0));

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
  if (canSubmit.value && canSubmitStatus(r.vendor_status)) {
    items.push({ label: 'Ajukan verifikasi', icon: 'pi pi-send', command: () => emit('submit', r) });
  }
  // Verifikasi langsung hanya untuk penyedia menunggu; bentuknya mengikuti model verifikasi tenant.
  if (r.vendor_status === 'pending') {
    if (verificationModel.value === 'drt_simple' && canVerify.value) {
      items.push({ label: 'Verifikasi', icon: 'pi pi-check', command: () => emit('verify-approve', r) });
      items.push({ label: 'Tolak', icon: 'pi pi-times', command: () => emit('verify-reject', r) });
    } else if (verificationModel.value === 'compliance_review' && canCompliance.value) {
      items.push({ label: 'Verifikasi Kepatuhan', icon: 'pi pi-shield', command: () => emit('compliance', r) });
    }
  }
  if (canDelete.value && canDeleteStatus(r.vendor_status)) {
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
/** Rating ringkas "4,5" atau strip. */
function ratingText(v) {
  return v == null || v === '' ? '—' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: 1 });
}

/** Persen kelengkapan profil (0–100) dari API. */
function kelengkapanPersen(row) {
  const n = Number(row?.kelengkapan_persen ?? 0);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
}

/** Jumlah paket pengadaan aktif yang sedang diikuti penyedia. */
function pengadaanDiikutiTotal(row) {
  const n = Number(row?.pengadaan_diikuti ?? row?.pengadaan_berjalan ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/** Kategori vendor sebagai teks. */
function kategoriText(row) {
  return Array.isArray(row.vendor_kategori) && row.vendor_kategori.length ? row.vendor_kategori.join(', ') : '—';
}

/** Parameter filter yang dikirim ke server. */
function filterParams() {
  return {
    status: filterStatus.value || undefined,
    kategori: filterKategori.value || undefined,
    keyword: appliedKeyword.value || undefined,
  };
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar vendor sesuai filter, urutan, dan paginasi. */
async function loadRows() {
  if (!props.fetchEnabled) {
    rows.value = [];
    total.value = 0;
    return;
  }
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'vendor', 'list', props.withWorkContext({
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      ...filterParams(),
    }));
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    statusCounts.value = res.summary?.status_counts ?? {};
    kategoriList.value = res.summary?.kategori_options ?? [];
    verificationModel.value = res.summary?.verification_model ?? 'drt_simple';
    includesPendingReview.value = Boolean(res.summary?.includes_pending_review);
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

/** Ekspor CSV seluruh vendor sesuai filter aktif (maks. 1000 baris). */
async function exportCsv() {
  exporting.value = true;
  try {
    const res = await module(props.moduleId, 'vendor', 'list', props.withWorkContext({ page: 1, limit: 1000, ...filterParams() }));
    const data = unwrapList(res.result);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode', 'Nama', 'NPWP', 'Kategori', 'Kelengkapan %', 'Pengadaan diikuti', 'Email', 'Telepon', 'PIC', 'Rating', 'Status'];
    const lines = data.map((r) =>
      [
        r.vendor_kode,
        r.vendor_nama,
        r.vendor_npwp,
        kategoriText(r),
        kelengkapanPersen(r),
        pengadaanDiikutiTotal(r),
        r.vendor_email,
        r.vendor_telp,
        r.pic_nama,
        r.vendor_rating_rata,
        statusLabel(r.vendor_status),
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
    a.download = 'penyedia.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${data.length} penyedia diekspor.`);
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

watch(() => props.fetchEnabled, (ok) => {
  if (ok) void loadRows();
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
        <Button v-if="canBlast" label="Pemberitahuan" icon="pi pi-megaphone" severity="secondary" outlined size="small" @click="emit('blast')" />
        <Button v-if="canInsert" label="Usulkan Penyedia" icon="pi pi-plus" size="small" class="pl-add" @click="emit('add')" />
      </div>
    </header>

    <!-- ── Kartu ringkasan ── -->
    <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-users" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Total Penyedia</span>
          <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Aktif</span>
          <strong class="pl-kpi-value">{{ jumlahAktif }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-minus-circle" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Nonaktif</span>
          <strong class="pl-kpi-value">{{ jumlahNonaktif }}</strong>
        </div>
      </article>
      <article class="pl-kpi">
        <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-ban" aria-hidden="true"></i></span>
        <div>
          <span class="pl-kpi-label">Blacklist</span>
          <strong class="pl-kpi-value">{{ jumlahBlacklist }}</strong>
        </div>
      </article>
    </section>

    <!-- ── Filter ── -->
    <section class="pl-filters">
      <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
        <label for="v-jabatan">Jabatan aktif</label>
        <Select
          id="v-jabatan"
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
        <label for="pl-f-status">Status penyedia</label>
        <Select id="pl-f-status" v-model="filterStatus" :options="statusSelect" option-label="label" option-value="value" size="small" placeholder="Semua status" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-filter">
        <label for="pl-f-kategori">Kategori</label>
        <Select id="pl-f-kategori" v-model="filterKategori" :options="kategoriSelect" option-label="label" option-value="value" filter size="small" placeholder="Semua Kategori" class="w-full" @change="applyFilters" />
      </div>
      <div class="pl-search">
        <i class="pi pi-search" aria-hidden="true"></i>
        <input
          v-model="keyword"
          type="text"
          placeholder="Cari nama, kode, NPWP, atau email..."
          aria-label="Cari nama, kode, NPWP, atau email penyedia"
          @keydown="onSearchKeydown"
        />
        <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
          <i class="pi pi-times" aria-hidden="true"></i>
        </button>
      </div>
      <Button icon="pi pi-search" label="Cari" size="small" aria-label="Cari penyedia" @click="applyFilters" />
    </section>

    <!-- ── Tabel ── -->
    <section class="pl-table-card">
      <div class="pl-table-scroll">
        <DataTable
          :value="rows"
          :loading="loading"
          data-key="vendor_id"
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
              <p>Belum ada penyedia untuk filter ini.</p>
            </div>
          </template>
          <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
            <template #body="{ index }">
              <span class="pl-row-no">{{ rowNo(index) }}</span>
            </template>
          </Column>
          <Column field="nama" header="Penyedia" sortable style="min-width: 15rem">
            <template #body="{ data }">
              <div class="pl-vendor-cell">
                <VendorAvatar :name="data.vendor_nama || ''" :logo-url="data.vendor_logo_url || ''" size="sm" />
                <div class="pl-vendor-cell-body">
                  <button type="button" class="pl-link" @click="emit('view', data)">
                    <RefHighlightText :text="data.vendor_nama" :keyword="appliedKeyword" />
                  </button>
                  <span class="pl-sub">
                    <RefHighlightText :text="[data.vendor_kode, data.vendor_npwp].filter(Boolean).join(' • ') || '—'" :keyword="appliedKeyword" />
                  </span>
                </div>
              </div>
            </template>
          </Column>
          <Column header="Kategori" style="min-width: 10rem">
            <template #body="{ data }">
              {{ kategoriText(data) }}
              <span v-if="data.vendor_tipe === 'perorangan'" class="pl-sub">Perorangan</span>
            </template>
          </Column>
          <Column header="Kontak" style="min-width: 12rem">
            <template #body="{ data }">
              {{ data.pic_nama || '—' }}
              <span class="pl-sub">{{ data.vendor_email || data.vendor_telp || '' }}</span>
            </template>
          </Column>
          <Column header="Kelengkapan" style="width: 4rem" header-class="text-center" body-class="text-center">
            <template #body="{ data }">
              <KelengkapanRing :percent="kelengkapanPersen(data)" />
            </template>
          </Column>
          <Column header="Pengadaan diikuti" style="min-width: 6rem" header-class="text-center" body-class="text-center">
            <template #body="{ data }">
              {{ pengadaanDiikutiTotal(data) }}
            </template>
          </Column>
          <Column field="rating" header="Rating" sortable style="min-width: 6rem">
            <template #body="{ data }"><strong>{{ ratingText(data.vendor_rating_rata) }}</strong></template>
          </Column>
          <Column field="status" header="Status" sortable style="min-width: 10.5rem">
            <template #body="{ data }"><RefStatusTag :status="data.vendor_status" /></template>
          </Column>
          <Column header="Aksi" style="width: 9rem">
            <template #body="{ data }">
              <div class="pl-actions">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail penyedia" @click="emit('view', data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
                <button
                  v-if="canUpdate && canEditStatus(data.vendor_status, true)"
                  type="button"
                  class="pl-icon-btn"
                  aria-label="Ubah penyedia"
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
          <span>{{ rangeText }} dari <strong>{{ total }}</strong> penyedia</span>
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
