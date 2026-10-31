<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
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
/** Kelompok untuk isian form. */
const formGroups = ref([]);
/** Jenis kelengkapan yang boleh dipetakan. */
const vendorTypes = ref([]);
/** Katalog jenis dokumen untuk persyaratan yang diunggah. */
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
  sourceMode: 'profile_or_upload',
  envelope: 'admin',
  required: true,
  active: true,
  maps: [],
  jenisDokumenKode: '',
});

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
    const blob = [row.nama, row.kode, row.group_nama, row.jenis_dokumen_nama, sourceLabel(row.source_mode), mapText(row)].join(' ').toLowerCase();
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
    formGroups.value = Array.isArray(res.summary?.groups) ? res.summary.groups : [];
    vendorTypes.value = Array.isArray(res.summary?.vendor_types) ? res.summary.vendor_types : [];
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
    const head = ['Kode', 'Nama', 'Kelompok', 'Strategi', 'Jenis dokumen', 'Wajib', 'Sampul', 'Pemetaan'];
    const lines = filteredRows.value.map((r) =>
      [r.kode, r.nama, r.group_nama, sourceLabel(r.source_mode), r.jenis_dokumen_nama, r.default_required ? 'Ya' : 'Tidak', ENVELOPE_LABEL[r.submission_envelope] || '', mapText(r)]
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

/** Opsi kelompok pada form. */
const formGroupOptions = computed(() => formGroups.value.map((g) => ({ label: g.nama, value: g.tender_requirement_group_id })));
/** Opsi jenis kelengkapan pada peta. */
const vendorTypeOptions = computed(() => vendorTypes.value.map((t) => ({ label: t.nama, value: t.vendor_requirement_type_id })));
/** Strategi ini memakai berkas, sehingga boleh ditautkan ke jenis dokumen. */
const butuhJenisDokumen = computed(() => form.sourceMode === 'profile_or_upload' || form.sourceMode === 'tender_upload');
/** Pilihan jenis dokumen: nama tampil, kode yang disimpan. */
const jenisDokumenPilihan = computed(() =>
  jenisDokumenRows.value.map((row) => ({ label: row.jenis_dokumen_nama, value: row.jenis_dokumen_kode })),
);
/** Nama jenis dokumen yang sedang dipilih. */
const jenisDokumenLabel = computed(
  () => jenisDokumenPilihan.value.find((o) => o.value === form.jenisDokumenKode)?.label || '—',
);
/** Opsi strategi pada form. */
const formSourceOptions = [
  { label: 'Dari profil', value: 'profile_only' },
  { label: 'Profil atau unggah', value: 'profile_or_upload' },
  { label: 'Unggah saat tender', value: 'tender_upload' },
];
/** Opsi sampul pada form. */
const formEnvelopeOptions = [
  { label: 'Administrasi', value: 'admin' },
  { label: 'Teknis', value: 'technical' },
  { label: 'Harga', value: 'financial' },
];
/** Opsi operator peta. */
const formOperatorOptions = [
  { label: 'Semua', value: 'all' },
  { label: 'Salah satu', value: 'any' },
  { label: 'Bersyarat', value: 'conditional' },
];
/** Label kelompok yang sedang dipilih. */
const formGroupLabel = computed(() => formGroupOptions.value.find((o) => o.value === form.groupId)?.label || '—');
/** Isian wajib yang masih kosong. */
const missingLabels = computed(() => {
  const missing = [];
  if (!form.groupId) missing.push('Kelompok');
  if (!String(form.kode).trim()) missing.push('Kode');
  if (!String(form.nama).trim()) missing.push('Nama');
  if (!form.sourceMode) missing.push('Strategi sumber');
  return missing;
});
/** Persen kelengkapan isian wajib. */
const formPercent = computed(() => Math.round(((4 - missingLabels.value.length) / 4) * 100));
/** Semua isian wajib sudah terisi. */
const formValid = computed(() => missingLabels.value.length === 0);
/** Baris ringkasan dialog. */
const formSummary = computed(() => [
  { icon: 'pi pi-folder', label: 'Kelompok', value: formGroupLabel.value },
  { icon: 'pi pi-tag', label: 'Kode', value: form.kode || '—' },
  { icon: 'pi pi-file', label: 'Nama', value: form.nama || '—' },
  { icon: 'pi pi-link', label: 'Strategi', value: sourceLabel(form.sourceMode) },
  { icon: 'pi pi-file', label: 'Jenis dokumen', value: butuhJenisDokumen.value ? jenisDokumenLabel.value : '—' },
]);

/** Kosongkan lalu buka dialog baru. */
function openCreate() {
  form.editing = false;
  form.error = '';
  form.id = '';
  form.groupId = formGroupOptions.value[0]?.value ?? '';
  form.kode = '';
  form.nama = '';
  form.sourceMode = 'profile_or_upload';
  form.envelope = 'admin';
  form.required = true;
  form.active = true;
  form.maps = [];
  form.jenisDokumenKode = '';
  form.visible = true;
}

/** Isi dialog dari baris daftar. */
function openEdit(row) {
  form.editing = true;
  form.error = '';
  form.id = row.tender_requirement_type_id;
  form.groupId = row.tender_requirement_group_id;
  form.kode = row.kode ?? '';
  form.nama = row.nama ?? '';
  form.sourceMode = row.source_mode || 'profile_or_upload';
  form.envelope = row.submission_envelope || 'admin';
  form.required = row.default_required !== false;
  form.active = row.is_active !== false;
  form.maps = (row.maps ?? []).map((m) => ({
    vendor_requirement_type_id: m.vendor_requirement_type_id,
    match_operator: m.match_operator || 'all',
  }));
  form.jenisDokumenKode = row.jenis_dokumen_kode || '';
  form.visible = true;
}

/** Tambah satu baris peta kelengkapan. */
function addMap() {
  form.maps.push({ vendor_requirement_type_id: '', match_operator: 'all' });
}

/** Hapus satu baris peta. */
function removeMap(index) {
  form.maps.splice(index, 1);
}

/** Simpan persyaratan lalu peta kelengkapannya. */
async function saveForm() {
  if (!formValid.value) {
    form.error = formatRequiredFieldsMessage(missingLabels.value);
    return;
  }
  form.saving = true;
  form.error = '';
  try {
    const saved = await module(MODULE_ID, 'type', 'save', {
      tender_requirement_type_id: form.id || undefined,
      tender_requirement_group_id: form.groupId,
      kode: form.kode,
      nama: form.nama,
      source_mode: form.sourceMode,
      default_required: form.required,
      submission_envelope: form.envelope,
      is_active: form.active,
      jenis_dokumen_kode: butuhJenisDokumen.value ? form.jenisDokumenKode || null : null,
    });
    const typeId = saved.result?.tender_requirement_type_id || form.id;
    if (form.sourceMode !== 'tender_upload' && typeId) {
      await module(MODULE_ID, 'map', 'save', {
        tender_requirement_type_id: typeId,
        maps: form.maps.filter((m) => m.vendor_requirement_type_id),
      });
    }
    toast.success(saved.message || 'Persyaratan disimpan.');
    form.visible = false;
    await loadRows();
  } catch (e) {
    form.error = formatUserFacingError(e);
  } finally {
    form.saving = false;
  }
}

/** Muat jenis dokumen yang boleh dipakai persyaratan unggah. */
async function loadJenisDokumen() {
  try {
    const res = await module(MODULE_ID, 'jenis_dokumen', 'list', {});
    jenisDokumenRows.value = Array.isArray(res.result) ? res.result : (res.result?.result ?? []);
  } catch {
    jenisDokumenRows.value = [];
  }
}

onMounted(() => {
  loadRows();
  loadJenisDokumen();
});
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
                  <span class="pl-name">
                    <AppHighlightText :text="data.nama" :keyword="appliedKeyword" />
                  </span>
                  <span class="pl-sub"><AppHighlightText :text="data.kode" :keyword="appliedKeyword" /></span>
                </template>
              </Column>
              <Column field="group_nama" header="Kelompok" sortable style="min-width: 8rem" />
              <Column field="source_mode" header="Strategi sumber" sortable style="min-width: 11rem">
                <template #body="{ data }">
                  <Tag :value="sourceLabel(data.source_mode)" :severity="sourceSeverity(data.source_mode)" />
                </template>
              </Column>
              <Column field="jenis_dokumen_nama" header="Jenis dokumen" sortable style="min-width: 11rem">
                <template #body="{ data }">{{ data.jenis_dokumen_nama || '—' }}</template>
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
              <Column v-if="can('type_save')" header="Aksi" style="width: 4.5rem">
                <template #body="{ data }">
                  <Button icon="pi pi-pencil" severity="secondary" text rounded size="small" aria-label="Ubah persyaratan" @click="openEdit(data)" />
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

    <AppFormDialog
      v-model:visible="form.visible"
      icon="pi pi-list-check"
      :title="form.editing ? 'Ubah persyaratan' : 'Tambah persyaratan'"
      :badge="form.editing ? 'Ubah Data' : 'Data Baru'"
      subtitle="Kelompok, strategi sumber, dan kelengkapan yang memenuhi."
      :save-label="form.editing ? 'Simpan Perubahan' : 'Simpan Persyaratan'"
      :saving="form.saving"
      :error="form.error"
      :percent="formPercent"
      :valid="formValid"
      :summary-rows="formSummary"
      info="Unggahan saat tender tidak dipetakan ke profil penyedia."
      @save="saveForm"
    >
      <section class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-file"></i></span>
          <div>
            <h3 class="afd-section-title">Informasi persyaratan</h3>
            <p class="afd-section-hint">Kode unik di instansi ini. Nama tampil pada daftar tender.</p>
          </div>
        </div>
        <div class="afd-grid">
          <div class="afd-field">
            <label for="mp-kelompok">Kelompok <span class="afd-req">*</span></label>
            <Select input-id="mp-kelompok" v-model="form.groupId" :options="formGroupOptions" option-label="label" option-value="value" placeholder="Pilih kelompok" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="mp-kode">Kode <span class="afd-req">*</span></label>
            <InputText id="mp-kode" v-model="form.kode" size="small" class="w-full" />
          </div>
          <div class="afd-field afd-span-2">
            <label for="mp-nama">Nama <span class="afd-req">*</span></label>
            <InputText id="mp-nama" v-model="form.nama" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label for="mp-sumber">Strategi sumber <span class="afd-req">*</span></label>
            <Select input-id="mp-sumber" v-model="form.sourceMode" :options="formSourceOptions" option-label="label" option-value="value" size="small" class="w-full" />
          </div>
          <div v-if="butuhJenisDokumen" class="afd-field">
            <label for="mp-jenis-dokumen">Jenis dokumen</label>
            <Select
              input-id="mp-jenis-dokumen"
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
            <label for="mp-sampul">Sampul</label>
            <Select input-id="mp-sampul" v-model="form.envelope" :options="formEnvelopeOptions" option-label="label" option-value="value" size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.required" binary input-id="mp-wajib" /><label for="mp-wajib">Wajib dipenuhi</label></div>
          </div>
          <div class="afd-field">
            <div class="afd-check"><Checkbox v-model="form.active" binary input-id="mp-aktif" /><label for="mp-aktif">Aktif</label></div>
          </div>
        </div>
      </section>

      <section v-if="form.sourceMode !== 'tender_upload'" class="afd-section">
        <div class="afd-section-head">
          <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-sitemap"></i></span>
          <div>
            <h3 class="afd-section-title">Kelengkapan yang memenuhi</h3>
            <p class="afd-section-hint">Semua berarti tiap jenis harus terpenuhi. Salah satu cukup satu jenis. Bersyarat disimpan dan belum dinilai.</p>
          </div>
        </div>
        <div v-for="(map, index) in form.maps" :key="index" class="afd-grid mb-2">
          <div class="afd-field">
            <label :for="`mp-jenis-${index}`">Jenis kelengkapan</label>
            <Select :input-id="`mp-jenis-${index}`" v-model="map.vendor_requirement_type_id" :options="vendorTypeOptions" option-label="label" option-value="value" placeholder="Pilih jenis" filter size="small" class="w-full" />
          </div>
          <div class="afd-field">
            <label :for="`mp-op-${index}`">Cara memenuhi</label>
            <div class="flex align-items-center gap-2">
              <Select :input-id="`mp-op-${index}`" v-model="map.match_operator" :options="formOperatorOptions" option-label="label" option-value="value" size="small" class="w-full" />
              <Button icon="pi pi-trash" severity="danger" text rounded size="small" aria-label="Hapus pemetaan" @click="removeMap(index)" />
            </div>
          </div>
        </div>
        <Button label="Tambah pemetaan" icon="pi pi-plus" severity="secondary" outlined size="small" @click="addMap" />
      </section>
    </AppFormDialog>
  </div>
</template>
