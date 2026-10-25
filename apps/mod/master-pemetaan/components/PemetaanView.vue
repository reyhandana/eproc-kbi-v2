<script setup>
/**
 * Master–detail pemetaan: daftar metode (kiri) dan tahap terpilih (kanan).
 */
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** ID modul dispatcher (sama dengan layar induk). */
  moduleId: { type: String, required: true },
});

const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + umpan balik UI
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat daftar metode. */
const pageError = ref('');
/** Keyword input daftar metode. */
const metodeKeyword = ref('');
/** Keyword terapan daftar metode. */
const appliedMetodeKeyword = ref('');
/** Daftar metode tenant. */
const metodeRows = ref([]);
/** Loading daftar metode. */
const metodeLoading = ref(false);
/** Baris metode yang dipilih. */
const selectedMetode = ref(null);

/** Keyword input daftar tahap. */
const tahapKeyword = ref('');
/** Keyword terapan daftar tahap. */
const appliedTahapKeyword = ref('');
/** Baris pemetaan tahap untuk metode terpilih. */
const tahapRows = ref([]);
/** Total pemetaan server-side. */
const tahapTotal = ref(0);
/** Loading daftar tahap. */
const tahapLoading = ref(false);
/** Opsi picklist tahap katalog. */
const tahapOptions = ref([]);

/** Dialog form pemetaan terbuka. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Draft pemetaan tahap. */
const form = ref({
  metode_tahap_id: null,
  metode_id: null,
  tahap_id: null,
  metode_tahap_urutan: 1,
  metode_tahap_wajib: true,
  metode_tahap_default: true,
  metode_tahap_tampil_vendor: true,
});
/** Menyimpan form pemetaan. */
const saving = ref(false);
/** Menu kebab + baris tahap aktif. */
const rowMenuRef = ref(null);
/** Baris tahap yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);

/** Boleh tambah pemetaan. */
const canInsert = computed(() => can('metode_tahap_insert'));
/** Boleh ubah pemetaan. */
const canUpdate = computed(() => can('metode_tahap_update'));
/** Boleh hapus pemetaan. */
const canDelete = computed(() => can('metode_tahap_delete'));
/** Label metode terpilih untuk header kanan. */
const selectedMetodeLabel = computed(() => {
  if (!selectedMetode.value) return '';
  return String(selectedMetode.value.metode_nama ?? '');
});
/** Tahap yang belum terpetakan (kecuali baris yang sedang diubah). */
const tahapSelectOptions = computed(() => {
  const used = new Set(tahapRows.value.map((row) => String(row.tahap_id)));
  if (formMode.value === 'edit' && form.value.tahap_id) {
    used.delete(String(form.value.tahap_id));
  }
  return tahapOptions.value.filter((row) => !used.has(String(row.tahap_id)));
});
/** Urutan default untuk pemetaan baru. */
const nextUrutan = computed(() => {
  const nums = tahapRows.value.map((row) => Number(row.metode_tahap_urutan) || 0);
  return nums.length ? Math.max(...nums) + 1 : 1;
});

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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, props.moduleId));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Pemetaan Metode–Tahap');
/** Subjudul dari description. */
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

/** Halaman aktif daftar tahap (1-based). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman daftar tahap. */
const pageCount = computed(() => Math.max(1, Math.ceil(tahapTotal.value / limit.value)));
/** Jendela nomor halaman (maks. 5). */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Teks rentang baris pager tahap. */
const rangeText = computed(() =>
  tahapTotal.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, tahapTotal.value)}`,
);
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** Item menu kebab per baris tahap. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (canUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openEdit(r) });
  }
  if (canDelete.value) {
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => handleDelete(r) });
  }
  return items;
});

/** Nomor urut baris tahap lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Nilai boolean kolom default (kosong = ya). */
function isDefaultTahap(row) {
  return row.metode_tahap_default === undefined ? true : Boolean(row.metode_tahap_default);
}

// ============================================================
// HANDLERS
// ============================================================
/** Kelas baris metode: klik + highlight terpilih. */
function metodeRowClass(data) {
  const selected = selectedMetode.value && data.metode_id === selectedMetode.value.metode_id;
  return selected ? 'emp-row-clickable emp-row-selected' : 'emp-row-clickable';
}

/** Muat daftar metode tenant (panel kiri). */
async function loadMetodeList({ keepSelection = true } = {}) {
  metodeLoading.value = true;
  pageError.value = '';
  try {
    const res = await module(props.moduleId, 'picklist', 'metode', {
      page: 1,
      limit: 200,
      keyword: appliedMetodeKeyword.value,
    });
    metodeRows.value = unwrapList(res.result);
    if (!keepSelection || !selectedMetode.value) {
      selectedMetode.value = metodeRows.value[0] ?? null;
      return;
    }
    const stillThere = metodeRows.value.find((row) => row.metode_id === selectedMetode.value.metode_id);
    selectedMetode.value = stillThere ?? metodeRows.value[0] ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    metodeRows.value = [];
    selectedMetode.value = null;
  } finally {
    metodeLoading.value = false;
  }
}

/** Muat pemetaan tahap untuk metode terpilih (panel kanan). */
async function loadTahapList() {
  if (!selectedMetode.value?.metode_id) {
    tahapRows.value = [];
    tahapTotal.value = 0;
    return;
  }
  tahapLoading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(props.moduleId, 'metode_tahap', 'list', {
      page,
      limit: limit.value,
      keyword: appliedTahapKeyword.value,
      metode_id: selectedMetode.value.metode_id,
    });
    tahapRows.value = unwrapList(res.result);
    tahapTotal.value = Number(res.total ?? 0);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    tahapRows.value = [];
    tahapTotal.value = 0;
  } finally {
    tahapLoading.value = false;
  }
}

/** Muat picklist tahap katalog untuk form. */
async function loadTahapOptions() {
  const res = await module(props.moduleId, 'picklist', 'tahap', { page: 1, limit: 200 });
  tahapOptions.value = unwrapList(res.result).map((row) => ({
    ...row,
    label: `${row.tahap_nama} (${row.tahap_kode})`,
  }));
}

/** Terapkan pencarian metode dan muat ulang panel kiri. */
function handleMetodeSearch() {
  appliedMetodeKeyword.value = metodeKeyword.value.trim();
  void loadMetodeList({ keepSelection: false });
}

/** Terapkan pencarian tahap pada metode terpilih. */
function handleTahapSearch() {
  appliedTahapKeyword.value = tahapKeyword.value.trim();
  first.value = 0;
  void loadTahapList();
}

/** Bersihkan kata kunci metode. */
function clearMetodeKeyword() {
  metodeKeyword.value = '';
  handleMetodeSearch();
}

/** Bersihkan kata kunci tahap. */
function clearTahapKeyword() {
  tahapKeyword.value = '';
  handleTahapSearch();
}

/** Enter di kolom cari metode. */
function onMetodeSearchKeydown(e) {
  if (e.key === 'Enter') handleMetodeSearch();
}

/** Enter di kolom cari tahap. */
function onTahapSearchKeydown(e) {
  if (e.key === 'Enter') handleTahapSearch();
}

/** Pindah halaman bernomor daftar tahap. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadTahapList();
}

/** Ganti baris per halaman daftar tahap. */
function onRowsChange() {
  first.value = 0;
  void loadTahapList();
}

/** Buka menu kebab baris tahap. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Muat ulang kedua panel. */
async function reloadAll() {
  await loadMetodeList({ keepSelection: true });
}

/** Pilih metode dari baris tabel kiri. */
function onMetodeRowClick(event) {
  const row = event?.data;
  if (!row?.metode_id) return;
  if (selectedMetode.value?.metode_id === row.metode_id) return;
  selectedMetode.value = row;
}

/** Buka form tambah pemetaan untuk metode terpilih. */
async function openCreate() {
  if (!selectedMetode.value?.metode_id) {
    toast.warning('Pilih metode di kiri terlebih dahulu.');
    return;
  }
  try {
    await loadTahapOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'create';
  form.value = {
    metode_tahap_id: null,
    metode_id: selectedMetode.value.metode_id,
    tahap_id: null,
    metode_tahap_urutan: nextUrutan.value,
    metode_tahap_wajib: true,
    metode_tahap_default: true,
    metode_tahap_tampil_vendor: true,
  };
  showForm.value = true;
}

/** Buka form ubah pemetaan. */
async function openEdit(row) {
  try {
    await loadTahapOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'edit';
  form.value = {
    metode_tahap_id: row.metode_tahap_id,
    metode_id: row.metode_id,
    tahap_id: row.tahap_id,
    metode_tahap_urutan: row.metode_tahap_urutan,
    metode_tahap_wajib: Boolean(row.metode_tahap_wajib),
    metode_tahap_default: row.metode_tahap_default === undefined ? true : Boolean(row.metode_tahap_default),
    metode_tahap_tampil_vendor: Boolean(row.metode_tahap_tampil_vendor),
  };
  showForm.value = true;
}

/** Simpan create/update pemetaan. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, 'metode_tahap', action, { ...form.value });
    toast.success(formMode.value === 'edit' ? 'Pemetaan diperbarui.' : 'Pemetaan disimpan.');
    showForm.value = false;
    emit('changed');
    await Promise.all([loadTahapList(), loadMetodeList({ keepSelection: true })]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Konfirmasi dan hapus pemetaan. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus pemetaan?', 'Tahap ini tidak lagi mengikuti metode tersebut.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'metode_tahap', 'delete', { metode_tahap_id: row.metode_tahap_id });
    toast.success('Pemetaan dihapus.');
    emit('changed');
    await Promise.all([loadTahapList(), loadMetodeList({ keepSelection: true })]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(
  () => selectedMetode.value?.metode_id,
  () => {
    appliedTahapKeyword.value = '';
    tahapKeyword.value = '';
    first.value = 0;
    void loadTahapList();
  },
);

onMounted(() => {
  void loadMetodeList({ keepSelection: false });
});

defineExpose({ reload: () => loadMetodeList({ keepSelection: true }) });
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
            :loading="metodeLoading || tahapLoading"
            @click="reloadAll"
          />
          <Button
            v-if="canInsert"
            label="Tambah tahap"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            :disabled="!selectedMetode"
            @click="openCreate"
          />
        </div>
      </header>

      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <div class="pl-split">
        <section class="pl-table-card" aria-label="Daftar metode">
          <h2 class="pl-pane-title">Metode</h2>
          <div class="pl-filters" style="border: 0; box-shadow: none; border-radius: 0">
            <div class="pl-search">
              <i class="pi pi-search" aria-hidden="true"></i>
              <input
                v-model="metodeKeyword"
                type="text"
                placeholder="Cari metode…"
                aria-label="Cari metode"
                @keydown="onMetodeSearchKeydown"
              />
              <button
                v-if="metodeKeyword"
                type="button"
                class="pl-search-clear"
                aria-label="Hapus kata kunci"
                @click="clearMetodeKeyword"
              >
                <i class="pi pi-times" aria-hidden="true"></i>
              </button>
            </div>
          </div>
          <div class="pl-table-scroll">
            <DataTable
              :value="metodeRows"
              :loading="metodeLoading"
              data-key="metode_id"
              :row-class="metodeRowClass"
              class="pl-table"
              @row-click="onMetodeRowClick"
            >
              <template #empty>
                <div class="pl-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada metode. Tambahkan di modul Metode terlebih dahulu.</p>
                </div>
              </template>
              <Column header="Kode" style="width: 6.5rem">
                <template #body="{ data }">
                  <AppHighlightText :text="data.metode_kode || '—'" :keyword="appliedMetodeKeyword" />
                </template>
              </Column>
              <Column header="Nama" style="min-width: 8rem">
                <template #body="{ data }">
                  <button type="button" class="pl-link" @click="onMetodeRowClick({ data })">
                    <AppHighlightText :text="data.metode_nama || '—'" :keyword="appliedMetodeKeyword" />
                  </button>
                </template>
              </Column>
              <Column header="Tahap" style="width: 4.5rem" header-class="text-center" body-class="text-center">
                <template #body="{ data }">{{ data.tahap_count ?? 0 }}</template>
              </Column>
            </DataTable>
          </div>
        </section>

        <section class="pl-table-card" aria-label="Daftar tahap metode">
          <div class="pl-pane-head">
            <div>
              <h2 class="pl-pane-title" style="padding: 0">Tahap</h2>
              <p v-if="selectedMetodeLabel" class="pl-pane-sub" style="padding: 0">{{ selectedMetodeLabel }}</p>
            </div>
          </div>
          <template v-if="!selectedMetode">
            <div class="pl-empty">
              <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
              <p>Klik satu metode di kiri untuk melihat dan mengatur tahapnya.</p>
            </div>
          </template>
          <template v-else>
            <div class="pl-filters" style="border: 0; box-shadow: none; border-radius: 0">
              <div class="pl-search">
                <i class="pi pi-search" aria-hidden="true"></i>
                <input
                  v-model="tahapKeyword"
                  type="text"
                  placeholder="Cari tahap…"
                  aria-label="Cari tahap"
                  @keydown="onTahapSearchKeydown"
                />
                <button
                  v-if="tahapKeyword"
                  type="button"
                  class="pl-search-clear"
                  aria-label="Hapus kata kunci"
                  @click="clearTahapKeyword"
                >
                  <i class="pi pi-times" aria-hidden="true"></i>
                </button>
              </div>
            </div>
            <div class="pl-table-scroll">
              <DataTable :value="tahapRows" :loading="tahapLoading" data-key="metode_tahap_id" lazy class="pl-table">
                <template #empty>
                  <div class="pl-empty">
                    <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                    <p>Belum ada tahap. Hubungkan tahap katalog ke metode ini.</p>
                  </div>
                </template>
                <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                  <template #body="{ index }">
                    <span class="pl-row-no">{{ rowNo(index) }}</span>
                  </template>
                </Column>
                <Column header="Tahap" style="min-width: 10rem">
                  <template #body="{ data }">
                    <button v-if="canUpdate" type="button" class="pl-link" @click="openEdit(data)">
                      <AppHighlightText :text="data.tahap_nama || '—'" :keyword="appliedTahapKeyword" />
                    </button>
                    <AppHighlightText v-else :text="data.tahap_nama || '—'" :keyword="appliedTahapKeyword" />
                    <span class="pl-pane-sub" style="padding: 0">{{ data.tahap_kode }}</span>
                  </template>
                </Column>
                <Column field="metode_tahap_urutan" header="Urutan" style="width: 5.5rem" />
                <Column header="Default" style="width: 5.5rem">
                  <template #body="{ data }">
                    <span class="pl-bool" :class="isDefaultTahap(data) ? 'pl-bool--yes' : 'pl-bool--no'">
                      {{ isDefaultTahap(data) ? 'Ya' : 'Tidak' }}
                    </span>
                  </template>
                </Column>
                <Column header="Wajib" style="width: 5.5rem">
                  <template #body="{ data }">
                    <span class="pl-bool" :class="data.metode_tahap_wajib ? 'pl-bool--yes' : 'pl-bool--no'">
                      {{ data.metode_tahap_wajib ? 'Ya' : 'Tidak' }}
                    </span>
                  </template>
                </Column>
                <Column header="Tampil vendor" style="width: 7rem">
                  <template #body="{ data }">
                    <span class="pl-bool" :class="data.metode_tahap_tampil_vendor ? 'pl-bool--info' : 'pl-bool--no'">
                      {{ data.metode_tahap_tampil_vendor ? 'Ya' : 'Tidak' }}
                    </span>
                  </template>
                </Column>
                <Column v-if="canUpdate || canDelete" header="Aksi" style="width: 7rem">
                  <template #body="{ data }">
                    <div class="pl-actions">
                      <button
                        v-if="canUpdate"
                        type="button"
                        class="pl-icon-btn"
                        aria-label="Ubah"
                        @click="openEdit(data)"
                      >
                        <i class="pi pi-pencil" aria-hidden="true"></i>
                      </button>
                      <button
                        type="button"
                        class="pl-icon-btn"
                        aria-label="Aksi lainnya"
                        aria-haspopup="true"
                        @click="openRowMenu($event, data)"
                      >
                        <i class="pi pi-ellipsis-v" aria-hidden="true"></i>
                      </button>
                    </div>
                  </template>
                </Column>
              </DataTable>
            </div>
            <Menu ref="rowMenuRef" :model="rowMenuItems" popup />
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
                <span>{{ rangeText }} dari <strong>{{ tahapTotal }}</strong> tahap</span>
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
          </template>
        </section>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="formMode === 'edit' ? 'Ubah tahap metode' : 'Tambah tahap metode'"
      :subtitle="selectedMetodeLabel"
      size="form"
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-mt-tahap">Tahap <span class="emp-req">*</span></label>
            <Select
              id="emp-mt-tahap"
              v-model="form.tahap_id"
              :options="tahapSelectOptions"
              option-label="label"
              option-value="tahap_id"
              placeholder="Pilih tahap"
              filter
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-mt-urutan">Urutan <span class="emp-req">*</span></label>
            <InputNumber id="emp-mt-urutan" v-model="form.metode_tahap_urutan" fluid :min="0" />
          </div>
          <div class="emp-field">
            <label for="emp-mt-default">Default (otomatis saat buat pengadaan)</label>
            <ToggleSwitch input-id="emp-mt-default" v-model="form.metode_tahap_default" />
          </div>
          <div class="emp-field">
            <label for="emp-mt-wajib">Wajib dilalui</label>
            <ToggleSwitch input-id="emp-mt-wajib" v-model="form.metode_tahap_wajib" />
          </div>
          <div class="emp-field">
            <label for="emp-mt-vendor">Tampil ke vendor</label>
            <ToggleSwitch input-id="emp-mt-vendor" v-model="form.metode_tahap_tampil_vendor" />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>

<style scoped>
.emp-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.85rem 1rem;
}

.emp-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.emp-field--full {
  grid-column: 1 / -1;
}

.emp-field label {
  font-weight: 600;
  font-size: 0.8rem;
}

.emp-req {
  color: var(--p-red-500, #ef4444);
}
</style>
