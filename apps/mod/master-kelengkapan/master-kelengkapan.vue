<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { formatRequiredFieldsMessage } from '../_shared/eprocFormValidation.ts';
import '../_shared/eprocMasterPage.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-kelengkapan';

/** Label cara mengisi jenis kelengkapan. */
const INPUT_LABEL = {
  form: 'Isian',
  file: 'Berkas',
  form_file: 'Isian dan berkas',
};

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Kelengkapan Vendor');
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
/** Seluruh jenis dari server. */
const allRows = ref([]);
/** Kata kunci yang sedang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah diterapkan. */
const appliedKeyword = ref('');
/** Filter kelompok; kosong = semua. */
const filterGroup = ref('');
/** Filter kritis; kosong = semua. */
const filterCritical = ref('');
/** Kolom urut dan arah. */
const sortField = ref('nama');
const sortOrder = ref(1);
/** Menu ekspor. */
const exportMenuRef = ref(null);
/** Sedang mengekspor. */
const exporting = ref(false);
/** Kelompok untuk isian form. */
const formGroups = ref([]);
/** Katalog jenis dokumen berkas kelengkapan. */
const jenisDokumenRows = ref([]);
/** Dialog tambah atau ubah. */
const form = reactive({
  visible: false,
  editing: false,
  saving: false,
  error: '',
  id: '',
  groupId: '',
  kode: '',
  nama: '',
  inputType: 'form_file',
  validityType: 'NONE',
  weight: 1,
  repeatable: false,
  counted: true,
  critical: false,
  review: true,
  onboarding: false,
  berlakuTipe: 'semua',
  active: true,
  jenisDokumenKode: '',
});

/** Opsi kelompok. */
const groupOptions = computed(() => {
  const names = [...new Set(allRows.value.map((r) => r.group_nama).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));
  return [{ label: 'Semua kelompok', value: '' }, ...names.map((n) => ({ label: n, value: n }))];
});

/** Opsi filter item kritis. */
const criticalOptions = [
  { label: 'Semua', value: '' },
  { label: 'Kritis', value: 'ya' },
  { label: 'Bukan kritis', value: 'tidak' },
];

/** Baris setelah filter dan urutan. */
const filteredRows = computed(() => {
  const q = appliedKeyword.value.trim().toLowerCase();
  const rows = allRows.value.filter((row) => {
    if (filterGroup.value && row.group_nama !== filterGroup.value) return false;
    if (filterCritical.value === 'ya' && !row.is_critical) return false;
    if (filterCritical.value === 'tidak' && row.is_critical) return false;
    if (!q) return true;
    const blob = [row.nama, row.kode, row.group_nama, row.jenis_dokumen_nama, INPUT_LABEL[row.input_type]].join(' ').toLowerCase();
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

/** Angka ringkasan. */
const jumlahTotal = computed(() => allRows.value.length);
const jumlahKritis = computed(() => allRows.value.filter((r) => r.is_critical).length);
const jumlahDihitung = computed(() => allRows.value.filter((r) => r.is_counted).length);
const jumlahReview = computed(() => allRows.value.filter((r) => r.perlu_review).length);

/** Nomor urut lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Muat daftar jenis kelengkapan. */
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

/** Urutkan kolom. */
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
    const head = ['Kode', 'Nama', 'Kelompok', 'Isian', 'Jenis dokumen', 'Kritis', 'Dihitung', 'Bobot'];
    const lines = filteredRows.value.map((r) =>
      [r.kode, r.nama, r.group_nama, INPUT_LABEL[r.input_type] || r.input_type, r.jenis_dokumen_nama, r.is_critical ? 'Ya' : 'Tidak', r.is_counted ? 'Ya' : 'Tidak', r.default_weight]
        .map(esc)
        .join(','),
    );
    const blob = new Blob([`\uFEFF${[head.map(esc).join(','), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kelengkapan-vendor.csv';
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`${filteredRows.value.length} jenis diekspor.`);
  } finally {
    exporting.value = false;
  }
}

/** Opsi kelompok pada form. */
const formGroupOptions = computed(() => formGroups.value.map((g) => ({ label: g.nama, value: g.vendor_requirement_group_id })));
/** Opsi cara isi. */
const inputOptions = [
  { label: 'Isian', value: 'form' },
  { label: 'Berkas', value: 'file' },
  { label: 'Isian dan berkas', value: 'form_file' },
];
/** Opsi masa berlaku. */
const validityOptions = [
  { label: 'Tanpa masa berlaku', value: 'NONE' },
  { label: 'Tanggal kedaluwarsa', value: 'EXPIRY_DATE' },
  { label: 'Periode', value: 'PERIOD' },
];
/** Untuk tipe penyedia mana jenis ini masuk penyebut. */
const berlakuOptions = [
  { label: 'Semua tipe', value: 'semua' },
  { label: 'Badan usaha', value: 'badan' },
  { label: 'Perorangan', value: 'perorangan' },
];
/** Label kelompok yang sedang dipilih. */
const formGroupLabel = computed(() => formGroupOptions.value.find((o) => o.value === form.groupId)?.label || '—');
/** Label cara isi yang sedang dipilih. */
const formInputLabel = computed(() => inputOptions.find((o) => o.value === form.inputType)?.label || '—');
/** Cara isi menyertakan berkas, sehingga boleh ditautkan ke jenis dokumen. */
const dokumenBerkas = computed(() => form.inputType === 'file' || form.inputType === 'form_file');
/** Pilihan jenis dokumen: nama tampil, kode yang disimpan. */
const jenisDokumenPilihan = computed(() =>
  jenisDokumenRows.value.map((row) => ({ label: row.jenis_dokumen_nama, value: row.jenis_dokumen_kode })),
);
/** Nama jenis dokumen yang sedang dipilih. */
const jenisDokumenLabel = computed(
  () => jenisDokumenPilihan.value.find((o) => o.value === form.jenisDokumenKode)?.label || '—',
);
/** Isian wajib yang masih kosong. */
const missingLabels = computed(() => {
  const missing = [];
  if (!form.groupId) missing.push('Kelompok');
  if (!String(form.kode).trim()) missing.push('Kode');
  if (!String(form.nama).trim()) missing.push('Nama');
  return missing;
});
/** Persen kelengkapan isian wajib. */
const formPercent = computed(() => Math.round(((3 - missingLabels.value.length) / 3) * 100));
/** Semua isian wajib sudah terisi. */
const formValid = computed(() => missingLabels.value.length === 0);
/** Baris ringkasan dialog. */
const formSummary = computed(() => [
  { icon: 'pi pi-folder', label: 'Kelompok', value: formGroupLabel.value },
  { icon: 'pi pi-tag', label: 'Kode', value: form.kode || '—' },
  { icon: 'pi pi-file', label: 'Nama', value: form.nama || '—' },
  { icon: 'pi pi-pencil', label: 'Cara isi', value: formInputLabel.value },
  { icon: 'pi pi-file', label: 'Jenis dokumen', value: dokumenBerkas.value ? jenisDokumenLabel.value : '—' },
]);

/** Muat jenis dokumen yang boleh dipakai kelengkapan berkas. */
async function loadJenisDokumen() {
  try {
    const res = await module(MODULE_ID, 'jenis_dokumen', 'list', {});
    jenisDokumenRows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
  } catch {
    jenisDokumenRows.value = [];
  }
}

/** Muat kelompok untuk pilihan form. */
async function loadGroups() {
  try {
    const res = await module(MODULE_ID, 'group', 'list', {});
    formGroups.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Kosongkan lalu buka dialog baru. */
function openCreate() {
  form.editing = false;
  form.error = '';
  form.id = '';
  form.groupId = formGroupOptions.value[0]?.value ?? '';
  form.kode = '';
  form.nama = '';
  form.inputType = 'form_file';
  form.validityType = 'NONE';
  form.weight = 1;
  form.repeatable = false;
  form.counted = true;
  form.critical = false;
  form.review = true;
  form.onboarding = false;
  form.berlakuTipe = 'semua';
  form.active = true;
  form.jenisDokumenKode = '';
  form.visible = true;
}

/** Isi dialog dari baris daftar. */
function openEdit(row) {
  form.editing = true;
  form.error = '';
  form.id = row.vendor_requirement_type_id;
  form.groupId = row.vendor_requirement_group_id;
  form.kode = row.kode ?? '';
  form.nama = row.nama ?? '';
  form.inputType = row.input_type || 'form_file';
  form.validityType = row.validity_type || 'NONE';
  form.weight = Number(row.default_weight ?? 1);
  form.repeatable = Boolean(row.is_repeatable);
  form.counted = row.is_counted !== false;
  form.critical = Boolean(row.is_critical);
  form.review = row.perlu_review !== false;
  form.onboarding = Boolean(row.is_onboarding_required);
  form.berlakuTipe = ['perorangan', 'badan', 'semua'].includes(row.berlaku_tipe) ? row.berlaku_tipe : 'semua';
  form.active = row.is_active !== false;
  form.jenisDokumenKode = row.jenis_dokumen_kode || '';
  form.visible = true;
}

/** Simpan jenis kelengkapan. */
async function saveForm() {
  if (!formValid.value) {
    form.error = formatRequiredFieldsMessage(missingLabels.value);
    return;
  }
  form.saving = true;
  form.error = '';
  try {
    const res = await module(MODULE_ID, 'type', 'save', {
      vendor_requirement_type_id: form.id || undefined,
      vendor_requirement_group_id: form.groupId,
      kode: form.kode,
      nama: form.nama,
      input_type: form.inputType,
      validity_type: form.validityType,
      default_weight: form.weight,
      is_repeatable: form.repeatable,
      is_counted: form.counted,
      is_critical: form.critical,
      perlu_review: form.review,
      is_onboarding_required: form.onboarding,
      berlaku_tipe: form.berlakuTipe,
      is_active: form.active,
      jenis_dokumen_kode: dokumenBerkas.value ? form.jenisDokumenKode || null : null,
    });
    toast.success(res.message || 'Jenis kelengkapan disimpan.');
    form.visible = false;
    await loadRows();
  } catch (e) {
    form.error = formatUserFacingError(e);
  } finally {
    form.saving = false;
  }
}

onMounted(() => {
  loadRows();
  loadGroups();
  loadJenisDokumen();
});
</script>

<template>
  <div class="module-master-kelengkapan">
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
            <Button
              v-if="can('type_save')"
              label="Tambah"
              icon="pi pi-plus"
              size="small"
              class="pl-add"
              @click="openCreate"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Total jenis</span>
              <strong class="pl-kpi-value">{{ jumlahTotal }}</strong>
            </div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-exclamation-circle" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Kritis</span>
              <strong class="pl-kpi-value">{{ jumlahKritis }}</strong>
            </div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-percentage" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Masuk hitungan</span>
              <strong class="pl-kpi-value">{{ jumlahDihitung }}</strong>
            </div>
          </article>
          <article class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-check-square" aria-hidden="true"></i></span>
            <div>
              <span class="pl-kpi-label">Perlu tinjauan</span>
              <strong class="pl-kpi-value">{{ jumlahReview }}</strong>
            </div>
          </article>
        </section>

        <section class="pl-filters">
          <div class="pl-filter">
            <label for="mk-f-group">Kelompok</label>
            <Select
              id="mk-f-group"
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
            <label for="mk-f-critical">Kritis</label>
            <Select
              id="mk-f-critical"
              v-model="filterCritical"
              :options="criticalOptions"
              option-label="label"
              option-value="value"
              size="small"
              placeholder="Semua"
              class="w-full"
              @change="applyFilters"
            />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input
              v-model="keyword"
              type="text"
              placeholder="Cari nama atau kode..."
              aria-label="Cari jenis kelengkapan"
              @keydown="onSearchKeydown"
            />
            <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="clearKeyword">
              <i class="pi pi-times" aria-hidden="true"></i>
            </button>
          </div>
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang daftar" :loading="loading" @click="loadRows" />
          <Button severity="secondary" outlined size="small" :loading="exporting" aria-haspopup="true" aria-label="Ekspor" @click="toggleExport">
            <i class="pi pi-download" aria-hidden="true"></i>
          </Button>
          <Menu ref="exportMenuRef" :model="exportItems" popup />
        </section>

        <section class="pl-table-card">
          <div class="pl-table-scroll">
            <DataTable
              :value="pageRows"
              :loading="loading"
              data-key="vendor_requirement_type_id"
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
                  <p>Belum ada jenis kelengkapan untuk filter ini.</p>
                </div>
              </template>
              <Column header="No" style="width: 3.25rem">
                <template #body="{ index }"><span class="pl-row-no">{{ rowNo(index) }}</span></template>
              </Column>
              <Column field="nama" header="Jenis kelengkapan" sortable style="min-width: 14rem">
                <template #body="{ data }">
                  <span class="pl-name">
                    <AppHighlightText :text="data.nama" :keyword="appliedKeyword" />
                  </span>
                  <span class="pl-sub"><AppHighlightText :text="data.kode" :keyword="appliedKeyword" /></span>
                </template>
              </Column>
              <Column field="group_nama" header="Kelompok" sortable style="min-width: 8rem" />
              <Column field="input_type" header="Cara isi" sortable style="min-width: 9rem">
                <template #body="{ data }">{{ INPUT_LABEL[data.input_type] || '—' }}</template>
              </Column>
              <Column field="jenis_dokumen_nama" header="Jenis dokumen" sortable style="min-width: 11rem">
                <template #body="{ data }">{{ data.jenis_dokumen_nama || '—' }}</template>
              </Column>
              <Column header="Wajib onboarding" style="width: 8rem">
                <template #body="{ data }">{{ data.is_onboarding_required ? 'Ya' : 'Tidak' }}</template>
              </Column>
              <Column header="Kritis" style="width: 6rem">
                <template #body="{ data }">
                  <Tag :value="data.is_critical ? 'Kritis' : 'Biasa'" :severity="data.is_critical ? 'danger' : 'secondary'" />
                </template>
              </Column>
              <Column header="Dihitung" style="width: 6.5rem">
                <template #body="{ data }">{{ data.is_counted ? 'Ya' : 'Tidak' }}</template>
              </Column>
              <Column field="default_weight" header="Bobot" sortable style="width: 5.5rem" />
              <Column header="Tinjauan" style="width: 7rem">
                <template #body="{ data }">{{ data.perlu_review ? 'Perlu' : 'Tidak' }}</template>
              </Column>
              <Column v-if="can('type_save')" header="Aksi" style="width: 4.5rem">
                <template #body="{ data }">
                  <Button icon="pi pi-pencil" severity="secondary" text rounded size="small" aria-label="Ubah jenis kelengkapan" @click="openEdit(data)" />
                </template>
              </Column>
            </DataTable>
          </div>
          <footer class="pl-pager">
            <div class="pl-pager-left">
              <span>Baris per halaman</span>
              <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" aria-label="Baris per halaman" @change="onRowsChange" />
              <span>{{ rangeText }} dari <strong>{{ total }}</strong> jenis</span>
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

    <AppFormDialog
      v-model:visible="form.visible"
      icon="pi pi-file"
      :title="form.editing ? 'Ubah jenis kelengkapan' : 'Tambah jenis kelengkapan'"
      :badge="form.editing ? 'Ubah Data' : 'Data Baru'"
      subtitle="Aturan isi, bobot, dan tinjauan untuk jenis dokumen penyedia."
      :save-label="form.editing ? 'Simpan Perubahan' : 'Simpan Jenis'"
      :saving="form.saving"
      :error="form.error"
      :percent="formPercent"
      :valid="formValid"
      :summary-rows="formSummary"
      info="Item kritis yang belum disetujui menahan aktivasi penyedia pertama kali."
      @save="saveForm"
    >
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-file"></i></span>
          <div>
            <h3 class="afd-section-title">Informasi jenis</h3>
            <p class="afd-section-hint">Kode unik di instansi ini.</p>
          </div>
        </div>
        <div class="afd-grid">
          <div class="afd-field">
            <label for="mk-kelompok">Kelompok <span class="afd-req">*</span></label>
            <Select input-id="mk-kelompok" v-model="form.groupId" :options="formGroupOptions" option-label="label" option-value="value" placeholder="Pilih kelompok" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="mk-kode">Kode <span class="afd-req">*</span></label>
            <InputText id="mk-kode" v-model="form.kode" size="small" class="w-full" />
          </div>
          <div class="afd-field afd-span-2">
            <label for="mk-nama">Nama <span class="afd-req">*</span></label>
            <InputText id="mk-nama" v-model="form.nama" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="mk-isi">Cara isi</label>
            <Select input-id="mk-isi" v-model="form.inputType" :options="inputOptions" option-label="label" option-value="value" size="small" class="w-full" />
          </div>
          <div v-if="dokumenBerkas" class="afd-field">
            <label for="mk-jenis-dokumen">Jenis dokumen</label>
            <Select
              input-id="mk-jenis-dokumen"
              v-model="form.jenisDokumenKode"
              :options="jenisDokumenPilihan"
              option-label="label"
              option-value="value"
              placeholder="Pilih jenis dokumen"
              filter
              show-clear
              size="small"
              class="w-full"
            />
          </div>
          <div class="afd-field">
            <label for="mk-berlaku">Masa berlaku</label>
            <Select input-id="mk-berlaku" v-model="form.validityType" :options="validityOptions" option-label="label" option-value="value" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="mk-bobot">Bobot</label>
            <InputNumber input-id="mk-bobot" v-model="form.weight" :min="0" :max-fraction-digits="2" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.repeatable" binary input-id="mk-ulang" /><label for="mk-ulang">Boleh lebih dari satu</label></div>
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.counted" binary input-id="mk-hitung" /><label for="mk-hitung">Masuk hitungan kelengkapan</label></div>
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.onboarding" binary input-id="mk-wajib" /><label for="mk-wajib">Wajib onboarding (profil penyedia)</label></div>
            <div class="pld-field">
              <label for="mk-berlaku">Berlaku untuk</label>
              <Select id="mk-berlaku" v-model="form.berlakuTipe" :options="berlakuOptions" option-label="label" option-value="value" size="small" class="w-full" />
            </div>
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.critical" binary input-id="mk-kritis" /><label for="mk-kritis">Kritis</label></div>
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.review" binary input-id="mk-tinjau" /><label for="mk-tinjau">Perlu tinjauan</label></div>
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.active" binary input-id="mk-aktif" /><label for="mk-aktif">Aktif</label></div>
          </div>
        </div>
      </section>
    </AppFormDialog>
  </div>
</template>
