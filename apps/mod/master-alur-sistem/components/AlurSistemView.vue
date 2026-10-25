<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import AlurFormDialog from './AlurFormDialog.vue';
import LevelFormDialog from './LevelFormDialog.vue';
import RefHighlightText from './RefHighlightText.vue';
import RefStatusTag from './RefStatusTag.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
});
const emit = defineEmits(['error']);
/** Error muat halaman. */
const pageError = ref('');

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC modul ini
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();
/** Paginasi server-side dengan default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
// ============================================================
/** Cari node modul di pohon boot berdasarkan module_id. */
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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, props.moduleId));
/** Judul header = name modul. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || props.moduleId);
/** Subjudul = description; kosong = disembunyikan. */
const pageSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb (segmen ke-2 menu). */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : pageTitle.value;
});

// ============================================================
// LABEL TIPE LANGKAH
// ============================================================
/** Label ramah untuk tipe langkah. */
const STEP_LABEL = {
  Level: 'Level jabatan',
  'All Level': 'Semua di level',
  Organisasi: 'Unit organisasi',
  Jabatan: 'Jabatan',
  Pilihan: 'Pilihan pengguna',
};

/** Label aksi setelah langkah. */
const AKSI_LABEL = { next: 'Lanjut', finish: 'Selesai', loop: 'Ulangi' };

// ============================================================
// STATE — DAFTAR ALUR
// ============================================================
/** Baris alur halaman ini. */
const rows = ref([]);
/** Total alur sesuai filter. */
const total = ref(0);
/** Loading daftar alur. */
const loading = ref(false);
/** Input pencarian. */
const keyword = ref('');
/** Keyword yang sudah diterapkan ke list (untuk highlight). */
const appliedKeyword = ref('');
/** Filter instansi: '' = semua data, 'semua' = alur semua instansi, atau uuid. */
const filterInstansi = ref('');
/** Filter flag ('' = semua). */
const filterFlag = ref('');
/** Alur terpilih untuk panel langkah. */
const selectedAlur = ref(null);

// ============================================================
// STATE — PICKLIST
// ============================================================
/** Pilihan instansi. */
const instansiOptions = ref([]);
/** Saran flag. */
const flagOptions = ref([]);
/** Semua jenis dokumen. */
const jenisDokumenOptions = ref([]);
/** Pilihan level organisasi untuk langkah. */
const levelOptions = ref([]);
/** Pilihan unit untuk langkah. */
const organisasiOptions = ref([]);
/** Pilihan jabatan untuk langkah. */
const jabatanOptions = ref([]);

// ============================================================
// STATE — LANGKAH
// ============================================================
/** Langkah alur terpilih (urut). */
const levels = ref([]);
/** Loading langkah. */
const levelsLoading = ref(false);
/** Tampilkan langkah nonaktif. */
const showInactive = ref(false);
/** Urutan diubah tetapi belum disimpan. */
const orderDirty = ref(false);

// ============================================================
// STATE — DIALOG
// ============================================================
/** Dialog alur. */
const alurDialogVisible = ref(false);
/** Alur yang diedit (null = baru). */
const editingAlur = ref(null);
/** Dialog langkah. */
const levelDialogVisible = ref(false);
/** Langkah yang diedit (null = baru). */
const editingLevel = ref(null);
/** Sedang menyimpan dari dialog. */
const saving = ref(false);
/** Menu kebab daftar alur. */
const alurMenuRef = ref(null);
/** Baris alur yang menu kebab-nya sedang dibuka. */
const alurMenuRow = ref(null);
/** Menu kebab daftar langkah. */
const levelMenuRef = ref(null);
/** Baris langkah yang menu kebab-nya sedang dibuka. */
const levelMenuRow = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Izin aksi per tombol. */
const canInsert = computed(() => can('alur_insert'));
const canUpdate = computed(() => can('alur_update'));
const canDelete = computed(() => can('alur_delete'));
const canCopy = computed(() => can('alur_copy'));
const canLevelInsert = computed(() => can('level_insert'));
const canLevelUpdate = computed(() => can('level_update'));
const canLevelDelete = computed(() => can('level_delete'));
const canReorder = computed(() => can('level_reorder'));

/** Opsi filter instansi dengan pilihan tambahan. */
const instansiFilterOptions = computed(() => [
  { instansi_id: '', instansi_nama: 'Semua data' },
  { instansi_id: 'semua', instansi_nama: 'Alur semua instansi' },
  ...instansiOptions.value,
]);

/** Opsi filter flag. */
const flagFilterOptions = computed(() => [{ flag: '' }, ...flagOptions.value]);

/** Langkah yang ditampilkan (nonaktif disaring bila toggle mati). */
const visibleLevels = computed(() =>
  showInactive.value ? levels.value : levels.value.filter((l) => Number(l.alur_level_active) === 1),
);
/** Tampilkan kolom aksi alur. */
const showAlurActions = computed(() => canUpdate.value || canCopy.value || canDelete.value);
/** Tampilkan kolom aksi langkah. */
const showLevelActions = computed(() => canLevelUpdate.value || canLevelDelete.value);
/** Halaman aktif daftar alur (1-based). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman daftar alur. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Jendela nomor halaman (maks. 5). */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Teks rentang baris pager alur. */
const rangeText = computed(() =>
  total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`,
);
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** Item menu kebab per baris alur. */
const alurMenuItems = computed(() => {
  const r = alurMenuRow.value;
  if (!r) return [];
  const items = [];
  if (canUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openAlurEdit(r) });
  }
  if (canCopy.value) {
    items.push({ label: 'Salin', icon: 'pi pi-copy', command: () => handleAlurCopy(r) });
  }
  if (canDelete.value) {
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => handleAlurDelete(r) });
  }
  return items;
});
/** Item menu kebab per baris langkah. */
const levelMenuItems = computed(() => {
  const r = levelMenuRow.value;
  if (!r) return [];
  const items = [];
  if (canLevelUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openLevelEdit(r) });
  }
  if (canLevelDelete.value) {
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => handleLevelDelete(r) });
  }
  return items;
});
/** Label alur terpilih untuk header panel kanan. */
const selectedAlurLabel = computed(() => selectedAlur.value?.alur_nama || '');

/** Nomor urut baris alur lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Buka menu kebab baris alur. */
function openAlurMenu(event, row) {
  alurMenuRow.value = row;
  alurMenuRef.value?.toggle(event);
}

/** Buka menu kebab baris langkah. */
function openLevelMenu(event, row) {
  levelMenuRow.value = row;
  levelMenuRef.value?.toggle(event);
}

/** Pindah halaman bernomor daftar alur. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti baris per halaman daftar alur. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Muat ulang daftar alur dan langkah terpilih. */
async function reloadAll() {
  await loadRows();
  if (selectedAlur.value) await loadLevels();
}

// ============================================================
// HANDLERS — PICKLIST
// ============================================================
/** Muat picklist untuk filter dan form alur. */
async function loadPicklists() {
  const [ins, flg, jd] = await Promise.all([
    module(props.moduleId, 'picklist', 'instansi', {}),
    module(props.moduleId, 'picklist', 'flag', {}),
    module(props.moduleId, 'picklist', 'jenis_dokumen', {}),
  ]);
  instansiOptions.value = unwrapList(ins.result);
  flagOptions.value = unwrapList(flg.result);
  jenisDokumenOptions.value = unwrapList(jd.result);
}

/** Muat picklist penerima langkah, disaring instansi alur terpilih bila ada. */
async function loadLevelPicklists() {
  const payload = selectedAlur.value?.instansi_id ? { instansi_id: selectedAlur.value.instansi_id } : {};
  const [lv, org, jab] = await Promise.all([
    module(props.moduleId, 'picklist', 'organisasi_level', payload),
    module(props.moduleId, 'picklist', 'organisasi', payload),
    module(props.moduleId, 'picklist', 'jabatan', payload),
  ]);
  levelOptions.value = unwrapList(lv.result);
  organisasiOptions.value = unwrapList(org.result);
  jabatanOptions.value = unwrapList(jab.result);
}

// ============================================================
// HANDLERS — DAFTAR ALUR
// ============================================================
/** Muat daftar alur sesuai filter + paginasi. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'alur', 'list', {
      page: Math.floor(first.value / limit.value) + 1,
      limit: limit.value,
      keyword: appliedKeyword.value,
      instansi_id: filterInstansi.value,
      flag: filterFlag.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    pageError.value = '';
    emit('error', '');
    // Pertahankan pilihan bila alur masih ada di halaman; jika tidak, kosongkan panel langkah.
    const still = rows.value.find((r) => r.alur_id === selectedAlur.value?.alur_id);
    if (still) {
      selectedAlur.value = still;
    } else if (selectedAlur.value) {
      selectedAlur.value = null;
      levels.value = [];
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    emit('error', pageError.value);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter/pencarian dari halaman pertama. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci lalu muat ulang. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter di kolom cari = terapkan. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

// ============================================================
// HANDLERS — LANGKAH
// ============================================================
/** Muat langkah alur terpilih. */
async function loadLevels() {
  if (!selectedAlur.value) return;
  levelsLoading.value = true;
  try {
    const res = await module(props.moduleId, 'level', 'list', {
      alur_id: selectedAlur.value.alur_id,
      include_inactive: true,
    });
    levels.value = unwrapList(res.result);
    orderDirty.value = false;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    levelsLoading.value = false;
  }
}

/** Pilih alur di daftar → tampilkan langkahnya. */
function selectAlur(row) {
  selectedAlur.value = row;
  void loadLevels();
}

/** Penerima langkah untuk ditampilkan di tabel. */
function recipientLabel(l) {
  if (l.alur_step === 'Level' || l.alur_step === 'All Level') return l.organisasi_level_nama || '—';
  if (l.alur_step === 'Organisasi') return l.organisasi_nama || '—';
  if (l.alur_step === 'Jabatan') return l.jabatan_nama || '—';
  return l.pilihan_flag || '—';
}

/** Geser langkah naik/turun di daftar lokal (belum tersimpan). */
function moveLevel(index, dir) {
  const list = visibleLevels.value;
  const target = index + dir;
  if (target < 0 || target >= list.length) return;
  const a = list[index];
  const b = list[target];
  const all = [...levels.value];
  const ia = all.findIndex((x) => x.alur_level_id === a.alur_level_id);
  const ib = all.findIndex((x) => x.alur_level_id === b.alur_level_id);
  [all[ia], all[ib]] = [all[ib], all[ia]];
  levels.value = all;
  orderDirty.value = true;
}

/** Simpan urutan langkah baru. */
async function handleSaveOrder() {
  if (!selectedAlur.value) return;
  saving.value = true;
  try {
    const res = await module(props.moduleId, 'level', 'reorder', {
      alur_id: selectedAlur.value.alur_id,
      urutan: levels.value.map((l) => l.alur_level_id),
    });
    toast.success(res.message || 'Urutan langkah disimpan.');
    await loadLevels();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka dialog tambah langkah. */
async function openLevelCreate() {
  try {
    await loadLevelPicklists();
    editingLevel.value = null;
    levelDialogVisible.value = true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog ubah langkah. */
async function openLevelEdit(row) {
  try {
    await loadLevelPicklists();
    editingLevel.value = row;
    levelDialogVisible.value = true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Simpan langkah (tambah/ubah). */
async function handleLevelSave(payload) {
  saving.value = true;
  try {
    const action = payload.alur_level_id ? 'update' : 'insert';
    const res = await module(props.moduleId, 'level', action, {
      ...payload,
      alur_id: selectedAlur.value.alur_id,
    });
    toast.success(res.message || 'Langkah disimpan.');
    levelDialogVisible.value = false;
    await Promise.all([loadLevels(), loadRows()]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus langkah setelah konfirmasi. */
async function handleLevelDelete(row) {
  const ok = await confirmDelete('Hapus langkah?', `Langkah "${row.alur_level_deskripsi}" akan dihapus dari alur.`);
  if (!ok) return;
  try {
    const res = await module(props.moduleId, 'level', 'delete', { alur_level_id: row.alur_level_id });
    toast.success(res.message || 'Langkah dihapus.');
    await Promise.all([loadLevels(), loadRows()]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

// ============================================================
// HANDLERS — ALUR
// ============================================================
/** Buka dialog tambah alur. */
function openAlurCreate() {
  editingAlur.value = null;
  alurDialogVisible.value = true;
}

/** Buka dialog ubah alur. */
function openAlurEdit(row) {
  editingAlur.value = row;
  alurDialogVisible.value = true;
}

/** Simpan alur (tambah/ubah). */
async function handleAlurSave(payload) {
  saving.value = true;
  try {
    const action = payload.alur_id ? 'update' : 'insert';
    const res = await module(props.moduleId, 'alur', action, payload);
    toast.success(res.message || 'Alur disimpan.');
    alurDialogVisible.value = false;
    await Promise.all([loadRows(), loadPicklists()]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Salin alur beserta langkahnya. */
async function handleAlurCopy(row) {
  try {
    const res = await module(props.moduleId, 'alur', 'copy', { alur_id: row.alur_id });
    toast.success(res.message || 'Alur disalin.');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Hapus alur setelah konfirmasi. */
async function handleAlurDelete(row) {
  const ok = await confirmDelete(
    'Hapus alur?',
    `Alur "${row.alur_nama}" beserta seluruh langkahnya akan dihapus.`,
  );
  if (!ok) return;
  try {
    const res = await module(props.moduleId, 'alur', 'delete', { alur_id: row.alur_id });
    toast.success(res.message || 'Alur dihapus.');
    if (selectedAlur.value?.alur_id === row.alur_id) {
      selectedAlur.value = null;
      levels.value = [];
    }
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Label rentang nilai alur (kosong bila tanpa batas). */
function rangeLabel(row) {
  const min = row.alur_nilai_min;
  const max = row.alur_nilai_max;
  if (min == null && max == null) return '';
  const f = (v) => formatRupiah(Number(v));
  if (min != null && max != null) return `${f(min)} s.d. < ${f(max)}`;
  return min != null ? `≥ ${f(min)}` : `< ${f(max)}`;
}

/** Kelas baris alur: klik + sorot yang dipilih. */
function alurRowClass(row) {
  return row.alur_id === selectedAlur.value?.alur_id ? 'emp-row-clickable emp-row-selected' : 'emp-row-clickable';
}

/** Kelas baris langkah: nonaktif redup, tembusan kuning. */
function levelRowClass(row) {
  if (Number(row.alur_level_active) !== 1) return 'mas-row-inactive';
  return Number(row.tembusan) === 1 ? 'mas-row-tembusan' : '';
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(async () => {
  try {
    await loadPicklists();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    emit('error', pageError.value);
  }
  await loadRows();
});

defineExpose({ reload: loadRows });
</script>

<template>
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
          <h1 class="pl-title">{{ pageTitle }}</h1>
          <p v-if="pageSubtitle" class="pl-subtitle">{{ pageSubtitle }}</p>
        </div>
        <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang daftar"
            :loading="loading || levelsLoading"
            @click="reloadAll"
          />
          <Button
            v-if="canInsert"
            label="Tambah alur"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            @click="openAlurCreate"
          />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <section class="pl-filters">
        <div class="pl-filter">
          <label for="mas-f-ins">Instansi</label>
          <Select
            id="mas-f-ins"
            v-model="filterInstansi"
            :options="instansiFilterOptions"
            option-label="instansi_nama"
            option-value="instansi_id"
            filter
            size="small"
            class="w-full"
            aria-label="Filter instansi"
            @change="applyFilters"
          />
        </div>
        <div class="pl-filter">
          <label for="mas-f-flag">Flag</label>
          <Select
            id="mas-f-flag"
            v-model="filterFlag"
            :options="flagFilterOptions"
            option-label="flag"
            option-value="flag"
            size="small"
            class="w-full"
            placeholder="Semua flag"
            show-clear
            aria-label="Filter flag"
            @change="applyFilters"
          />
        </div>
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true"></i>
          <input
            v-model="keyword"
            type="text"
            placeholder="Cari nama atau keterangan alur…"
            aria-label="Cari nama atau keterangan alur"
            @keydown="onSearchKeydown"
          />
          <button
            v-if="keyword"
            type="button"
            class="pl-search-clear"
            aria-label="Hapus kata kunci"
            @click="clearKeyword"
          >
            <i class="pi pi-times" aria-hidden="true"></i>
          </button>
        </div>
      </section>

      <div class="pl-split">
        <section class="pl-table-card" aria-label="Daftar alur">
          <h2 class="pl-pane-title">Daftar alur</h2>
          <div class="pl-table-scroll">
            <DataTable
              :value="rows"
              :loading="loading"
              data-key="alur_id"
              lazy
              :row-class="alurRowClass"
              class="pl-table"
              @row-click="(e) => selectAlur(e.data)"
            >
              <template #empty>
                <div class="pl-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada alur. Tambahkan alur baru untuk mulai mengatur langkahnya.</p>
                </div>
              </template>
              <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                <template #body="{ index }">
                  <span class="pl-row-no">{{ rowNo(index) }}</span>
                </template>
              </Column>
              <Column header="Alur" style="min-width: 12rem">
                <template #body="{ data }">
                  <button type="button" class="pl-link" @click.stop="selectAlur(data)">
                    <RefHighlightText :text="data.alur_nama || '—'" :keyword="appliedKeyword" />
                  </button>
                  <span v-if="data.alur_keterangan" class="mas-sub">
                    <RefHighlightText :text="data.alur_keterangan" :keyword="appliedKeyword" />
                  </span>
                  <span class="mas-sub">{{ data.instansi_nama || 'Semua instansi' }} · {{ data.jumlah_level }} langkah</span>
                  <span v-if="rangeLabel(data)" class="mas-sub">Nilai dokumen: {{ rangeLabel(data) }}</span>
                </template>
              </Column>
              <Column header="Flag / jenis dokumen" style="min-width: 10rem">
                <template #body="{ data }">
                  <span v-for="f in data.alur_flag" :key="f" class="mas-chip">{{ f }}</span>
                  <div>
                    <span
                      v-for="jd in data.jenis_dokumen"
                      :key="jd.jenis_dokumen_id"
                      class="mas-chip"
                      :class="{ 'mas-chip--default': jd.as_default }"
                      :title="jd.as_default ? 'Alur bawaan' : ''"
                    >
                      {{ jd.jenis_dokumen_nama }}<template v-if="jd.as_default"> ★</template>
                    </span>
                  </div>
                </template>
              </Column>
              <Column header="Status" style="width: 6.5rem">
                <template #body="{ data }"><RefStatusTag :active="data.alur_active" /></template>
              </Column>
              <Column v-if="showAlurActions" header="Aksi" style="width: 7rem">
                <template #body="{ data }">
                  <div class="pl-actions" @click.stop>
                    <button
                      v-if="canUpdate"
                      type="button"
                      class="pl-icon-btn"
                      aria-label="Ubah alur"
                      @click="openAlurEdit(data)"
                    >
                      <i class="pi pi-pencil" aria-hidden="true"></i>
                    </button>
                    <button
                      type="button"
                      class="pl-icon-btn"
                      aria-label="Aksi lainnya"
                      aria-haspopup="true"
                      @click="openAlurMenu($event, data)"
                    >
                      <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                    </button>
                  </div>
                </template>
              </Column>
            </DataTable>
          </div>
          <Menu ref="alurMenuRef" :model="alurMenuItems" popup />
          <footer class="pl-pager">
            <div class="pl-pager-left">
              <span>Baris per halaman</span>
              <Select
                v-model="limit"
                :options="rowsOptions"
                size="small"
                class="pl-pager-select"
                aria-label="Baris per halaman"
                @change="onRowsChange"
              />
              <span>{{ rangeText }} dari <strong>{{ total }}</strong> alur</span>
            </div>
            <nav class="pl-pager-right" aria-label="Navigasi halaman">
              <button
                type="button"
                class="pl-page-btn"
                :disabled="currentPage <= 1"
                aria-label="Halaman sebelumnya"
                @click="goPage(currentPage - 1)"
              >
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
              <button
                type="button"
                class="pl-page-btn"
                :disabled="currentPage >= pageCount"
                aria-label="Halaman berikutnya"
                @click="goPage(currentPage + 1)"
              >
                <i class="pi pi-angle-right" aria-hidden="true"></i>
              </button>
            </nav>
          </footer>
        </section>

        <section class="pl-table-card" aria-label="Langkah alur">
          <div class="pl-pane-head">
            <div>
              <h2 class="pl-pane-title" style="padding: 0">Langkah</h2>
              <p class="pl-pane-sub" style="padding: 0">{{ selectedAlurLabel || 'Pilih alur di kiri' }}</p>
            </div>
            <div v-if="selectedAlur" class="pl-actions flex flex-wrap align-items-center gap-2">
              <label class="inline-flex align-items-center gap-2 text-sm">
                <Checkbox v-model="showInactive" binary input-id="mas-show-inactive" />
                Tampilkan nonaktif
              </label>
              <Button
                v-if="canReorder && orderDirty"
                label="Simpan urutan"
                icon="pi pi-save"
                size="small"
                :loading="saving"
                @click="handleSaveOrder"
              />
              <Button
                v-if="canLevelInsert"
                label="Tambah langkah"
                icon="pi pi-plus"
                size="small"
                @click="openLevelCreate"
              />
            </div>
          </div>
          <template v-if="!selectedAlur">
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Pilih salah satu alur di kiri untuk melihat langkahnya.</p>
            </div>
          </template>
          <template v-else>
            <div class="pl-table-scroll">
              <DataTable
                :value="visibleLevels"
                :loading="levelsLoading"
                data-key="alur_level_id"
                :row-class="levelRowClass"
                class="pl-table"
              >
                <template #empty>
                  <div class="pl-empty">
                    <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                    <p>Alur ini belum punya langkah.</p>
                  </div>
                </template>
                <Column v-if="canReorder" header="" style="width: 5rem">
                  <template #body="{ index }">
                    <div class="pl-actions">
                      <button
                        type="button"
                        class="pl-icon-btn"
                        :disabled="index === 0"
                        aria-label="Naikkan langkah"
                        @click="moveLevel(index, -1)"
                      >
                        <i class="pi pi-arrow-up" aria-hidden="true"></i>
                      </button>
                      <button
                        type="button"
                        class="pl-icon-btn"
                        :disabled="index === visibleLevels.length - 1"
                        aria-label="Turunkan langkah"
                        @click="moveLevel(index, 1)"
                      >
                        <i class="pi pi-arrow-down" aria-hidden="true"></i>
                      </button>
                    </div>
                  </template>
                </Column>
                <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                  <template #body="{ index }">
                    <span class="pl-row-no">{{ index + 1 }}</span>
                  </template>
                </Column>
                <Column header="Langkah" style="min-width: 10rem">
                  <template #body="{ data }">
                    <button v-if="canLevelUpdate" type="button" class="pl-link" @click="openLevelEdit(data)">
                      {{ data.alur_level_deskripsi || '—' }}
                    </button>
                    <strong v-else>{{ data.alur_level_deskripsi }}</strong>
                    <span class="mas-sub">{{ STEP_LABEL[data.alur_step] || data.alur_step }}: {{ recipientLabel(data) }}</span>
                    <span v-if="data.alur_keterangan" class="mas-sub">{{ data.alur_keterangan }}</span>
                  </template>
                </Column>
                <Column header="Sifat" style="width: 7rem">
                  <template #body="{ data }">
                    <span v-if="Number(data.approval) === 1" class="mas-mark" title="Persetujuan">A</span>
                    <span v-if="Number(data.edit_all) === 1" class="mas-mark" title="Boleh mengubah isi">E</span>
                    <span v-if="Number(data.tembusan) === 1" class="mas-mark" title="Hanya tembusan">T</span>
                    <span v-if="Number(data.sign) === 1" class="mas-mark" title="Penandatangan">S</span>
                  </template>
                </Column>
                <Column header="Setelahnya" style="width: 6.5rem">
                  <template #body="{ data }">{{ AKSI_LABEL[data.alur_aksi] || data.alur_aksi }}</template>
                </Column>
                <Column v-if="showLevelActions" header="Aksi" style="width: 7rem">
                  <template #body="{ data }">
                    <div class="pl-actions">
                      <button
                        v-if="canLevelUpdate"
                        type="button"
                        class="pl-icon-btn"
                        aria-label="Ubah langkah"
                        @click="openLevelEdit(data)"
                      >
                        <i class="pi pi-pencil" aria-hidden="true"></i>
                      </button>
                      <button
                        type="button"
                        class="pl-icon-btn"
                        aria-label="Aksi lainnya"
                        aria-haspopup="true"
                        @click="openLevelMenu($event, data)"
                      >
                        <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                      </button>
                    </div>
                  </template>
                </Column>
              </DataTable>
            </div>
            <Menu ref="levelMenuRef" :model="levelMenuItems" popup />
          </template>
        </section>
      </div>
    </div>

    <AlurFormDialog
      v-model:visible="alurDialogVisible"
      :alur="editingAlur"
      :instansi-options="instansiOptions"
      :flag-options="flagOptions"
      :jenis-dokumen-options="jenisDokumenOptions"
      :saving="saving"
      @save="handleAlurSave"
    />
    <LevelFormDialog
      v-model:visible="levelDialogVisible"
      :level="editingLevel"
      :level-options="levelOptions"
      :organisasi-options="organisasiOptions"
      :jabatan-options="jabatanOptions"
      :saving="saving"
      @save="handleLevelSave"
    />
  </div>
</template>
