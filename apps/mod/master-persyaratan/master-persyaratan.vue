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
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import '../_shared/eprocMasterPage.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-persyaratan';

/** Label strategi sumber untuk pengguna. */
const SOURCE_LABEL = {
  profile_only: 'Dari profil',
  profile_or_upload: 'Profil atau unggah',
  tender_upload: 'Unggah saat tender',
};

/** Label operator pemetaan. */
const OPERATOR_LABEL = {
  all: 'semua',
  any: 'salah satu',
  conditional: 'bersyarat',
};

/** Label sampul penawaran. */
const ENVELOPE_LABEL = {
  admin: 'Administrasi',
  technical: 'Teknis',
  financial: 'Harga',
};

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
/** Kartu ringkasan tersembunyi sampai diminta. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Paginasi tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// HEADER MODUL
// ============================================================
/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata modul dari boot. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Persyaratan Tender');
/** Subjudul halaman. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb dari menu modul. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Segmen terakhir breadcrumb. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Pesan gagal muat. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Seluruh persyaratan dari server. */
const allRows = ref([]);
/** Kata kunci yang sedang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah diterapkan (highlight). */
const appliedKeyword = ref('');
/** Filter kelompok; kosong = semua. */
const filterGroup = ref('');
/** Filter strategi sumber; kosong = semua. */
const filterSource = ref('');
/** Kolom urut dan arah PrimeVue. */
const sortField = ref('nama');
const sortOrder = ref(1);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);

/** Label strategi sumber. */
function sourceLabel(value) {
  return SOURCE_LABEL[value] || '—';
}

/** Nada warna strategi sumber. */
function sourceSeverity(value) {
  if (value === 'profile_only') return 'info';
  if (value === 'tender_upload') return 'warn';
  return 'success';
}

/** Teks pemetaan satu persyaratan. */
function mapText(row) {
  const maps = Array.isArray(row.maps) ? row.maps : [];
  if (!maps.length) return '';
  return maps
    .map((m) => `${m.vendor_nama || m.vendor_kode} (${OPERATOR_LABEL[m.match_operator] || m.match_operator})`)
    .join(', ');
}

/** Opsi kelompok dari data yang sudah dimuat. */
const groupOptions = computed(() => {
  const names = [...new Set(allRows.value.map((r) => r.group_nama).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  return [{ label: 'Semua kelompok', value: '' }, ...names.map((n) => ({ label: n, value: n }))];
});

/** Opsi strategi sumber. */
const sourceOptions = [
  { label: 'Semua strategi', value: '' },
  { label: 'Dari profil', value: 'profile_only' },
  { label: 'Profil atau unggah', value: 'profile_or_upload' },
  { label: 'Unggah saat tender', value: 'tender_upload' },
];

/** Baris setelah filter dan urutan. */
const filteredRows = computed(() => {
  const q = appliedKeyword.value.trim().toLowerCase();
  const rows = allRows.value.filter((row) => {
    if (filterGroup.value && row.group_nama !== filterGroup.value) return false;
    if (filterSource.value && row.source_mode !== filterSource.value) return false;
    if (!q) return true;
    const blob = [row.nama, row.kode, row.group_nama, sourceLabel(row.source_mode), mapText(row)].join(' ').toLowerCase();
    return blob.includes(q);
  });
  const field = sortField.value || 'nama';
  const dir = sortOrder.value === -1 ? -1 : 1;
  return [...rows].sort((a, b) => String(a[field] ?? '').localeCompare(String(b[field] ?? ''), 'id') * dir);
});

/** Halaman yang tampil. */
const pageRows = computed(() => filteredRows.value.slice(first.value, first.value + limit.value));
/** Jumlah baris setelah filter. */
const total = computed(() => filteredRows.value.length);
/** Halaman aktif. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Jendela nomor halaman. */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris di footer. */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
/** Pilihan baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Angka ringkasan dari daftar yang sudah dimuat. */
const jumlahTotal = computed(() => allRows.value.length);
const jumlahProfil = computed(() => allRows.value.filter((r) => r.source_mode === 'profile_only').length);
const jumlahCampuran = computed(() => allRows.value.filter((r) => r.source_mode === 'profile_or_upload').length);
const jumlahTender = computed(() => allRows.value.filter((r) => r.source_mode === 'tender_upload').length);

/** Nomor urut lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Muat daftar persyaratan. */
async function loadRows() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    allRows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan saringan dari halaman pertama. */
function applyFilters() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
}

/** Hapus kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter pada kolom cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Urutkan kolom pada daftar yang sudah dimuat. */
function onSort(event) {
  sortField.value = event.sortField || 'nama';
  sortOrder.value = event.sortOrder || 1;
  first.value = 0;
}

/** Pindah halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
}

/** Ganti jumlah baris per halaman. */
function onRowsChange() {
  first.value = 0;
}

/** Item menu ekspor. */
const exportItems = [{ label: 'Ekspor CSV', icon: 'pi pi-file', command: () => void exportCsv() }];

/** Buka menu ekspor. */
function toggleExport(event) {
  exportMenuRef.value?.toggle(event);
}

/** Unduh CSV sesuai filter aktif. */
function exportCsv() {
  exporting.value = true;
  try {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const head = ['Kode', 'Nama', 'Kelompok', 'Strategi', 'Wajib', 'Sampul', 'Pemetaan'];
    const lines = filteredRows.value.map((r) =>
      [r.kode, r.nama, r.group_nama, sourceLabel(r.source_mode), r.default_required ? 'Ya' : 'Tidak', ENVELOPE_LABEL[r.submission_envelope] || '', mapText(r)]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`\uFEFF${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'persyaratan-tender.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredRows.value.length} persyaratan diekspor.`);
  } finally {
    exporting.value = false;
  }
}

onMounted(loadRows);
</script>

<template>
  <div class="module-master-persyaratan">
    <div class="eproc-master-page">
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

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Total persyaratan</span>
              <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
            </div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-id-card" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Dari profil</span>
              <strong class="pl-kpi-value">{{ jumlahProfil }}</strong>
            </div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-upload" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Profil atau unggah</span>
              <strong class="pl-kpi-value">{{ jumlahCampuran }}</strong>
            </div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-file" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Unggah saat tender</span>
              <strong class="pl-kpi-value">{{ jumlahTender }}</strong>
            </div>
          </article>
        </section>

        <section class="pl-filters">
          <div class="pl-filter">
            <label for="mp-f-group">Kelompok</label>
            <Select
              id="mp-f-group"
              v-model="filterGroup"
              :options="groupOptions"
              option-label="label"
              option-value="value"
              size="small"
              placeholder="Semua kelompok"
              class="w-full"
              @change="applyFilters"
            />
          </div>
          <div class="pl-filter">
            <label for="mp-f-source">Strategi</label>
            <Select
              id="mp-f-source"
              v-model="filterSource"
              :options="sourceOptions"
              option-label="label"
              option-value="value"
              size="small"
              placeholder="Semua strategi"
              class="w-full"
              @change="applyFilters"
            />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input
              v-model="keyword"
              type="text"
              placeholder="Cari nama, kode, atau kelengkapan..."
              aria-label="Cari persyaratan tender"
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
              :value="pageRows"
              :loading="loading"
              data-key="tender_requirement_type_id"
              lazy
              removable-sort
              :sort-field="sortField"
              :sort-order="sortOrder"
              class="pl-table"
              @sort="onSort"
            >
              <template #empty>
                <div class="pl-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-inbox"></i></span>
                  <p>Belum ada persyaratan untuk filter ini.</p>
                </div>
              </template>
              <Column header="No" style="width: 3.25rem">
                <template #body="{ index }"><span class="pl-row-no">{{ rowNo(index) }}</span></template>
              </Column>
              <Column field="nama" header="Persyaratan" sortable style="min-width: 14rem">
                <template #body="{ data }">
                  <strong>
                    <AppHighlightText :text="data.nama" :keyword="appliedKeyword" />
                  </strong>
                  <span class="pl-sub"><AppHighlightText :text="data.kode" :keyword="appliedKeyword" /></span>
                </template>
              </Column>
              <Column field="group_nama" header="Kelompok" sortable style="min-width: 8rem" />
              <Column field="source_mode" header="Strategi sumber" sortable style="min-width: 11rem">
                <template #body="{ data }">
                  <Tag :value="sourceLabel(data.source_mode)" :severity="sourceSeverity(data.source_mode)" />
                </template>
              </Column>
              <Column header="Wajib" style="width: 6rem">
                <template #body="{ data }">{{ data.default_required ? 'Ya' : 'Tidak' }}</template>
              </Column>
              <Column header="Sampul" style="min-width: 8rem">
                <template #body="{ data }">{{ ENVELOPE_LABEL[data.submission_envelope] || '—' }}</template>
              </Column>
              <Column header="Kelengkapan yang memenuhi" style="min-width: 16rem">
                <template #body="{ data }">
                  <div v-if="data.maps?.length" class="pl-tags">
                    <Tag
                      v-for="m in data.maps"
                      :key="m.vendor_requirement_type_id"
                      :value="`${m.vendor_nama || m.vendor_kode} · ${OPERATOR_LABEL[m.match_operator] || m.match_operator}`"
                      severity="secondary"
                    />
                  </div>
                  <span v-else class="pl-sub">Tidak dipetakan ke profil</span>
                </template>
              </Column>
            </DataTable>
          </div>
          <footer class="pl-pager">
            <div class="pl-pager-left">
              <span>Baris per halaman</span>
              <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
              <span>{{ rangeText }} dari <strong>{{ total }}</strong> persyaratan</span>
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
    </div>
  </div>
</template>
