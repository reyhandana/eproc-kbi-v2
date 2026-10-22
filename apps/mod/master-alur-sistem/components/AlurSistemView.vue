<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import AppMenuIcon from '@/components/ui/AppMenuIcon.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { iconSeverityToPrimeflexClass, parseIconField } from '@/utils/iconField';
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
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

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
/** Props AppMenuIcon dari string icon. */
const pageIconProps = computed(() => {
  const { classNames, color, severity } = parseIconField(String(fwModule.value?.icon ?? ''));
  return {
    icon: classNames || 'pi pi-fw pi-folder',
    iconStyle: color ? { color } : null,
    iconColorClass: severity ? iconSeverityToPrimeflexClass(severity) : '',
  };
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

/** Bersihkan kata kunci lalu muat ulang. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter di kolom cari = terapkan. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Event paginator. */
function onPage(event) {
  onPaginatorPage(event);
  void loadRows();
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

/** Kelas baris alur: sorot yang dipilih. */
function alurRowClass(row) {
  return row.alur_id === selectedAlur.value?.alur_id ? 'mas-row-selected' : '';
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
    emit('error', formatUserFacingError(e));
  }
  await loadRows();
});

defineExpose({ reload: loadRows });
</script>

<template>
  <div class="drc-list-root" style="display: flex; flex: 1 1 auto; min-height: 0; flex-direction: column">
    <div class="drc-shell">
      <!-- ── Header modul (dari fw_modules) ── -->
      <header class="drc-shell-header">
        <div class="drc-shell-header-text min-w-0">
          <h1 class="drc-page-title">
            <AppMenuIcon v-bind="pageIconProps" aria-hidden="true" />
            <span>{{ pageTitle }}</span>
          </h1>
          <p v-if="pageSubtitle" class="drc-page-subtitle">{{ pageSubtitle }}</p>
        </div>
        <div class="drc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button v-if="canInsert" label="Tambah alur" icon="pi pi-plus" size="small" @click="openAlurCreate" />
        </div>
      </header>

      <!-- ── Body: daftar alur + langkah ── -->
      <div class="drc-shell-body">
        <div class="mas-grid">
          <!-- Panel alur -->
          <section class="drc-card mas-panel" aria-label="Daftar alur">
            <div class="mas-panel-head">
              <h2 class="mas-panel-title"><i class="ti ti-route" aria-hidden="true" /> Daftar alur</h2>
              <Button
                icon="pi pi-refresh"
                severity="secondary"
                outlined
                rounded
                size="small"
                aria-label="Muat ulang daftar alur"
                :loading="loading"
                @click="loadRows"
              />
            </div>
            <div class="mas-filters">
              <Select
                v-model="filterInstansi"
                :options="instansiFilterOptions"
                option-label="instansi_nama"
                option-value="instansi_id"
                filter
                size="small"
                class="mas-filter-field"
                aria-label="Filter instansi"
                @change="applyFilters"
              />
              <Select
                v-model="filterFlag"
                :options="flagFilterOptions"
                option-label="flag"
                option-value="flag"
                size="small"
                class="mas-filter-field"
                placeholder="Semua flag"
                show-clear
                aria-label="Filter flag"
                @change="applyFilters"
              />
              <IconField class="mas-filter-field" style="flex: 2 1 12rem">
                <InputIcon class="pi pi-search" />
                <InputText
                  v-model="keyword"
                  class="w-full"
                  size="small"
                  placeholder="Cari nama atau keterangan alur…"
                  @keydown="onSearchKeydown"
                />
                <InputIcon
                  v-if="keyword"
                  class="pi pi-times"
                  role="button"
                  tabindex="0"
                  aria-label="Hapus kata kunci"
                  style="cursor: pointer"
                  @click="clearKeyword"
                  @keydown.enter.prevent="clearKeyword"
                />
              </IconField>
            </div>

            <DataTable
              :value="rows"
              :loading="loading"
              data-key="alur_id"
              lazy
              scrollable
              scroll-height="flex"
              selection-mode="single"
              :row-class="alurRowClass"
              class="p-datatable-sm"
              @row-click="(e) => selectAlur(e.data)"
            >
              <template #empty>
                <div class="mas-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada alur. Tambahkan alur baru untuk mulai mengatur langkahnya.</p>
                </div>
              </template>
              <Column header="Alur">
                <template #body="{ data }">
                  <strong><RefHighlightText :text="data.alur_nama" :keyword="appliedKeyword" /></strong>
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
              <Column header="Status" style="width: 6rem">
                <template #body="{ data }"><RefStatusTag :active="data.alur_active" /></template>
              </Column>
              <Column header="" style="width: 9.5rem">
                <template #body="{ data }">
                  <div class="flex gap-1 justify-content-end" @click.stop>
                    <Button
                      v-if="canUpdate"
                      icon="pi pi-pencil"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      aria-label="Ubah alur"
                      @click="openAlurEdit(data)"
                    />
                    <Button
                      v-if="canCopy"
                      icon="pi pi-copy"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      aria-label="Salin alur"
                      @click="handleAlurCopy(data)"
                    />
                    <Button
                      v-if="canDelete"
                      icon="pi pi-trash"
                      severity="danger"
                      text
                      rounded
                      size="small"
                      aria-label="Hapus alur"
                      @click="handleAlurDelete(data)"
                    />
                  </div>
                </template>
              </Column>
            </DataTable>
          </section>

          <!-- Panel langkah -->
          <section class="drc-card mas-panel" aria-label="Langkah alur">
            <div class="mas-panel-head">
              <h2 class="mas-panel-title">
                <i class="ti ti-list-details" aria-hidden="true" />
                {{ selectedAlur ? `Langkah: ${selectedAlur.alur_nama}` : 'Langkah alur' }}
              </h2>
              <div v-if="selectedAlur" class="flex flex-wrap align-items-center gap-2">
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
                  severity="secondary"
                  outlined
                  @click="openLevelCreate"
                />
              </div>
            </div>

            <div v-if="!selectedAlur" class="mas-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Pilih salah satu alur di sebelah kiri untuk melihat langkahnya.</p>
            </div>
            <DataTable
              v-else
              :value="visibleLevels"
              :loading="levelsLoading"
              data-key="alur_level_id"
              scrollable
              scroll-height="flex"
              :row-class="levelRowClass"
              class="p-datatable-sm"
            >
              <template #empty>
                <div class="mas-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Alur ini belum punya langkah.</p>
                </div>
              </template>
              <Column header="" style="width: 5rem">
                <template #body="{ index }">
                  <div v-if="canReorder" class="flex gap-1">
                    <Button
                      icon="pi pi-arrow-up"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      :disabled="index === 0"
                      aria-label="Naikkan langkah"
                      @click="moveLevel(index, -1)"
                    />
                    <Button
                      icon="pi pi-arrow-down"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      :disabled="index === visibleLevels.length - 1"
                      aria-label="Turunkan langkah"
                      @click="moveLevel(index, 1)"
                    />
                  </div>
                </template>
              </Column>
              <Column header="No" style="width: 3rem">
                <template #body="{ index }">{{ index + 1 }}</template>
              </Column>
              <Column header="Langkah">
                <template #body="{ data }">
                  <strong>{{ data.alur_level_deskripsi }}</strong>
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
              <Column header="Aksi" style="width: 5.5rem">
                <template #body="{ data }">{{ AKSI_LABEL[data.alur_aksi] || data.alur_aksi }}</template>
              </Column>
              <Column header="" style="width: 6rem">
                <template #body="{ data }">
                  <div class="flex gap-1 justify-content-end">
                    <Button
                      v-if="canLevelUpdate"
                      icon="pi pi-pencil"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      aria-label="Ubah langkah"
                      @click="openLevelEdit(data)"
                    />
                    <Button
                      v-if="canLevelDelete"
                      icon="pi pi-trash"
                      severity="danger"
                      text
                      rounded
                      size="small"
                      aria-label="Hapus langkah"
                      @click="handleLevelDelete(data)"
                    />
                  </div>
                </template>
              </Column>
            </DataTable>
          </section>
        </div>
      </div>

      <!-- ── Footer: paginasi daftar alur ── -->
      <footer class="drc-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          record-label="alur"
          @page="onPage"
        />
      </footer>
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
