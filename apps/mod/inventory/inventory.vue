<script setup>
/**
 * Modul inventory — stok internal, permintaan, mutasi (layout pl-page).
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import '../_shared/eprocMasterPage.css';
import './inventory.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'inventory';

// Dispatcher API + RBAC + toast + formatter + metadata
const { module } = useApi();
/** Konteks jabatan aktif. */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextError,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
/** Opsi Select jabatan. */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** Filter jabatan + reload. */
const jabatanFilter = computed({
  get: () => activeUserJabatanId.value,
  set: (v) => {
    setActiveUserJabatanId(v);
    void boot();
  },
});
/** API modul dengan user_jabatan_id. */
function api(option, action, data = {}) {
  return module(MODULE_ID, option, action, withWorkContext(data));
}
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatNumber } = useUtils();
const auth = useAuthStore();
/** Paginasi tabel server-side. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Toggle kartu KPI (default tersembunyi). */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Tab aktif: barang | permintaan | mutasi. */
const activeTab = ref('barang');
/** Flag tenant. */
const inventoryEnabled = ref(false);
/** KPI ringkas dari data_list. */
const kpi = reactive({ item_count: 0, stok_habis: 0, permintaan_terbuka: 0 });
/** Baris tabel aktif. */
const tableRows = ref([]);
/** Total record. */
const tableTotal = ref(0);
/** Keyword filter. */
const keyword = ref('');
/** Keyword yang sudah diterapkan (highlight). */
const appliedKeyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Saving modal. */
const saving = ref(false);
/** Menu kebab + baris aktif. */
const rowMenuRef = ref(null);
/** Baris yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);

/** Form master barang. */
const itemForm = reactive({
  inventory_id: null,
  inventory_nama: '',
  inventory_tipe: 'barang',
  inventory_satuan: '',
  inventory_stok: 0,
});
/** Form permintaan. */
const reqForm = reactive({
  inventory_permintaan_id: null,
  inventory_id: null,
  inventory_permintaan_qty: 1,
  inventory_permintaan_catatan: '',
});
/** Form mutasi. */
const mutForm = reactive({
  inventory_id: null,
  inventory_mutasi_tipe: 'masuk',
  inventory_mutasi_qty: 1,
  inventory_mutasi_catatan: '',
});
/** Opsi barang untuk select. */
const itemOptions = ref([]);

/** Opsi tipe mutasi. */
const mutasiTipeOptions = [
  { label: 'Masuk', value: 'masuk' },
  { label: 'Keluar', value: 'keluar' },
  { label: 'Opname', value: 'opname' },
];

/** Boleh ubah master barang. */
const canUpdateItem = computed(() => can('inventory_update') && inventoryEnabled.value);
/** Boleh putuskan permintaan. */
const canDecide = computed(() => can('inventory_permintaan_decide') && inventoryEnabled.value);
/** Boleh mutasi stok. */
const canMutasi = computed(() => can('inventory_mutasi_insert') && inventoryEnabled.value);
/** Boleh permintaan. */
const canMutateReq = computed(() => can('inventory_permintaan_upsert') && inventoryEnabled.value);

/** Label tombol buat baru / judul dialog create. */
const createLabel = computed(() => {
  if (activeTab.value === 'barang') return 'Tambah barang';
  if (activeTab.value === 'permintaan') return 'Ajukan permintaan';
  return 'Catat mutasi';
});

/** Judul dialog form. */
const formTitle = computed(() => {
  if (activeTab.value === 'barang' && formMode.value === 'edit') return 'Ubah barang';
  return createLabel.value;
});

/** Boleh tombol buat. */
const canCreate = computed(() => {
  if (!inventoryEnabled.value) return false;
  if (activeTab.value === 'barang') return can('inventory_insert');
  if (activeTab.value === 'permintaan') return canMutateReq.value;
  return canMutasi.value;
});

/** data-key tabel menurut tab. */
const tableDataKey = computed(() => {
  if (activeTab.value === 'barang') return 'inventory_id';
  if (activeTab.value === 'permintaan') return 'inventory_permintaan_id';
  return 'inventory_mutasi_id';
});

/** Placeholder pencarian menurut tab. */
const searchPlaceholder = computed(() => {
  if (activeTab.value === 'barang') return 'Cari nama atau tipe…';
  if (activeTab.value === 'permintaan') return 'Cari barang atau catatan…';
  return 'Cari barang atau catatan…';
});

/** Label entitas di pager. */
const recordLabel = computed(() => {
  if (activeTab.value === 'barang') return 'barang';
  if (activeTab.value === 'permintaan') return 'permintaan';
  return 'mutasi';
});

/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Manajemen Inventory');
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
  const match = pageTitle.value.match(/\(([^)]+)\)\s*$/);
  return match ? match[1] : pageTitle.value;
});

/** Halaman aktif (1-based). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(tableTotal.value / limit.value)));
/** Jendela nomor halaman (maks. 5). */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = Math.max(1, pageCount.value - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Teks rentang baris di pager. */
const rangeText = computed(() =>
  tableTotal.value === 0
    ? '0'
    : `${first.value + 1}–${Math.min(first.value + limit.value, tableTotal.value)}`,
);
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);

/** Item menu kebab untuk baris barang. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r || activeTab.value !== 'barang') return [];
  const items = [];
  if (canUpdateItem.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openItemEdit(r) });
  }
  return items;
});

/** Payload list array atau legacy. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Nomor urut baris lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Severity tag status permintaan. */
function reqSeverity(status) {
  if (status === 'disetujui') return 'success';
  if (status === 'ditolak') return 'danger';
  if (status === 'diajukan') return 'warn';
  return 'secondary';
}

/** Muat KPI + flag. */
async function loadMeta() {
  const res = await api('data', 'list', {});
  const data = res.result ?? {};
  inventoryEnabled.value = Boolean(data.inventory_enabled);
  kpi.item_count = Number(data.kpi?.item_count ?? 0);
  kpi.stok_habis = Number(data.kpi?.stok_habis ?? 0);
  kpi.permintaan_terbuka = Number(data.kpi?.permintaan_terbuka ?? 0);
}

/** Muat opsi barang untuk select. */
async function loadItemOptions() {
  if (!inventoryEnabled.value || !can('inventory_list')) return;
  const res = await api('inventory', 'list', { page: 1, limit: 200 });
  itemOptions.value = unwrapList(res.result);
}

/** Muat list sesuai tab. */
async function loadList() {
  if (!inventoryEnabled.value) {
    tableRows.value = [];
    tableTotal.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const payload = { page, limit: limit.value, keyword: appliedKeyword.value };
    let res;
    if (activeTab.value === 'barang') {
      res = await api('inventory', 'list', payload);
    } else if (activeTab.value === 'permintaan') {
      res = await api('inventory_permintaan', 'list', payload);
    } else {
      res = await api('inventory_mutasi', 'list', payload);
    }
    tableRows.value = unwrapList(res.result);
    tableTotal.value = Number(res.total ?? res.result?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    tableRows.value = [];
  } finally {
    loading.value = false;
  }
}

/** Muat ulang meta + list. */
async function reloadAll() {
  await loadMeta();
  if (inventoryEnabled.value) {
    await loadItemOptions();
    await loadList();
  }
}

/** Terapkan keyword. */
function applyFilter() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadList();
}

/** Enter pada kotak cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    applyFilter();
  }
}

/** Hapus kata kunci dan muat ulang. */
function clearKeyword() {
  keyword.value = '';
  appliedKeyword.value = '';
  first.value = 0;
  void loadList();
}

/** Ganti jumlah baris per halaman. */
function onRowsChange() {
  first.value = 0;
  void loadList();
}

/** Loncat ke halaman 1-based. */
function goPage(page) {
  const p = Math.min(Math.max(1, page), pageCount.value);
  first.value = (p - 1) * limit.value;
  void loadList();
}

/** Pilih tab daftar. */
function setTab(tab) {
  if (activeTab.value === tab) return;
  activeTab.value = tab;
}

/** Boot halaman. */
async function boot() {
  pageError.value = '';
  try {
    if (!can('data_list')) {
      pageError.value = 'Anda tidak memiliki izin untuk melihat inventory.';
      return;
    }
    await reloadAll();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Buka form sesuai tab. */
function openCreate() {
  formMode.value = 'create';
  if (activeTab.value === 'barang') {
    itemForm.inventory_id = null;
    itemForm.inventory_nama = '';
    itemForm.inventory_tipe = 'barang';
    itemForm.inventory_satuan = '';
    itemForm.inventory_stok = 0;
  } else if (activeTab.value === 'permintaan') {
    reqForm.inventory_permintaan_id = null;
    reqForm.inventory_id = itemOptions.value[0]?.inventory_id ?? null;
    reqForm.inventory_permintaan_qty = 1;
    reqForm.inventory_permintaan_catatan = '';
  } else {
    mutForm.inventory_id = itemOptions.value[0]?.inventory_id ?? null;
    mutForm.inventory_mutasi_tipe = 'masuk';
    mutForm.inventory_mutasi_qty = 1;
    mutForm.inventory_mutasi_catatan = '';
  }
  showForm.value = true;
}

/** Buka ubah barang. */
function openItemEdit(row) {
  formMode.value = 'edit';
  itemForm.inventory_id = row.inventory_id;
  itemForm.inventory_nama = row.inventory_nama || '';
  itemForm.inventory_tipe = row.inventory_tipe || 'barang';
  itemForm.inventory_satuan = row.inventory_satuan || '';
  itemForm.inventory_stok = Number(row.inventory_stok ?? 0);
  showForm.value = true;
}

/** Buka menu kebab baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Simpan form aktif. */
async function saveForm() {
  saving.value = true;
  try {
    let res;
    if (activeTab.value === 'barang') {
      const payload = {
        inventory_id: itemForm.inventory_id,
        inventory_nama: itemForm.inventory_nama,
        inventory_tipe: itemForm.inventory_tipe,
        inventory_satuan: itemForm.inventory_satuan,
      };
      if (formMode.value === 'create') {
        payload.inventory_stok = itemForm.inventory_stok;
        res = await api('inventory', 'insert', payload);
      } else {
        res = await api('inventory', 'update', payload);
      }
    } else if (activeTab.value === 'permintaan') {
      res = await api('inventory_permintaan', 'upsert', {
        inventory_permintaan_id: reqForm.inventory_permintaan_id,
        inventory_id: reqForm.inventory_id,
        inventory_permintaan_qty: reqForm.inventory_permintaan_qty,
        inventory_permintaan_catatan: reqForm.inventory_permintaan_catatan,
        submit: true,
      });
    } else {
      res = await api('inventory_mutasi', 'insert', {
        inventory_id: mutForm.inventory_id,
        inventory_mutasi_tipe: mutForm.inventory_mutasi_tipe,
        inventory_mutasi_qty: mutForm.inventory_mutasi_qty,
        inventory_mutasi_catatan: mutForm.inventory_mutasi_catatan,
      });
    }
    toast.success(res?.message || 'Tersimpan.');
    showForm.value = false;
    await loadMeta();
    await loadItemOptions();
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Putuskan permintaan. */
async function decideReq(row, decision) {
  const ok = await confirm(
    decision === 'setujui' ? 'Setujui permintaan?' : 'Tolak permintaan?',
    decision === 'setujui' ? 'Stok akan dikurangi sesuai jumlah permintaan.' : 'Permintaan akan ditolak.',
  );
  if (!ok) return;
  try {
    const res = await api('inventory_permintaan', 'decide', {
      inventory_permintaan_id: row.inventory_permintaan_id,
      decision,
    });
    toast.success(res?.message || 'Keputusan tersimpan.');
    await loadMeta();
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(activeTab, () => {
  first.value = 0;
  void loadList();
});

onMounted(async () => {
  const ok = await loadJabatanOptions();
  if (!ok && workContextError.value) {
    pageError.value = workContextError.value;
    return;
  }
  await boot();
});
</script>

<template>
  <div class="module-inventory" :class="{ 'fw-dialog-host': showForm }">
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
              v-if="inventoryEnabled"
              type="button"
              :icon="summaryToggleIcon"
              severity="secondary"
              outlined
              size="small"
              :aria-label="summaryToggleLabel"
              :aria-pressed="showSummary"
              :title="summaryToggleLabel"
              @click="toggleSummary"
            />
            <Button
              icon="pi pi-refresh"
              severity="secondary"
              outlined
              size="small"
              aria-label="Muat ulang daftar"
              :loading="loading"
              :disabled="!inventoryEnabled"
              @click="reloadAll"
            />
            <Button
              v-if="canCreate"
              :label="createLabel"
              icon="pi pi-plus"
              size="small"
              class="pl-add"
              @click="openCreate"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <Message v-if="!inventoryEnabled && !pageError" severity="warn" :closable="false">
          Fitur inventory nonaktif. Aktifkan di Konfigurasi Mesin Pengadaan bila organisasi ini
          mengelola stok internal.
        </Message>

        <section
          v-if="inventoryEnabled && showSummary"
          class="pl-kpis"
          aria-label="Ringkasan inventory"
        >
          <div class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--blue" aria-hidden="true"><i class="pi pi-box"></i></span>
            <div class="min-w-0">
              <span class="pl-kpi-label">Jumlah barang</span>
              <span class="pl-kpi-value">{{ formatNumber(kpi.item_count) }}</span>
            </div>
          </div>
          <div class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--orange" aria-hidden="true"><i class="pi pi-exclamation-triangle"></i></span>
            <div class="min-w-0">
              <span class="pl-kpi-label">Stok habis</span>
              <span class="pl-kpi-value">{{ formatNumber(kpi.stok_habis) }}</span>
            </div>
          </div>
          <div class="pl-kpi">
            <span class="pl-kpi-icon pl-kpi-icon--green" aria-hidden="true"><i class="pi pi-inbox"></i></span>
            <div class="min-w-0">
              <span class="pl-kpi-label">Permintaan terbuka</span>
              <span class="pl-kpi-value">{{ formatNumber(kpi.permintaan_terbuka) }}</span>
            </div>
          </div>
        </section>

        <template v-if="inventoryEnabled">
          <section class="pl-filters">
        <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
          <label for="wc-jabatan">Jabatan aktif</label>
          <Select
            id="wc-jabatan"
            v-model="jabatanFilter"
            :options="jabatanSelect"
            option-label="label"
            option-value="value"
            placeholder="Pilih jabatan…"
            size="small"
            class="w-full"
          />
        </div>
            <div class="pl-search">
              <i class="pi pi-search" aria-hidden="true"></i>
              <input
                v-model="keyword"
                type="text"
                :placeholder="searchPlaceholder"
                :aria-label="searchPlaceholder"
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

          <section class="pl-table-card inv-table-card">
            <div class="inv-tabbar" role="tablist" aria-label="Pilih daftar">
              <button
                type="button"
                class="inv-tab"
                :class="{ 'inv-tab--active': activeTab === 'barang' }"
                role="tab"
                :aria-selected="activeTab === 'barang'"
                @click="setTab('barang')"
              >
                <i class="pi pi-box" aria-hidden="true"></i>
                <span>Barang</span>
              </button>
              <button
                type="button"
                class="inv-tab"
                :class="{ 'inv-tab--active': activeTab === 'permintaan' }"
                role="tab"
                :aria-selected="activeTab === 'permintaan'"
                @click="setTab('permintaan')"
              >
                <i class="pi pi-send" aria-hidden="true"></i>
                <span>Permintaan</span>
              </button>
              <button
                type="button"
                class="inv-tab"
                :class="{ 'inv-tab--active': activeTab === 'mutasi' }"
                role="tab"
                :aria-selected="activeTab === 'mutasi'"
                @click="setTab('mutasi')"
              >
                <i class="pi pi-arrows-h" aria-hidden="true"></i>
                <span>Mutasi</span>
              </button>
            </div>

            <div class="inv-view-pane" role="tabpanel">
              <div class="pl-table-scroll">
                <DataTable
                  :key="activeTab"
                  :value="tableRows"
                  :loading="loading"
                  :data-key="tableDataKey"
                  lazy
                  class="pl-table"
                >
                  <template #empty>
                    <div class="pl-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>
                        {{
                          appliedKeyword
                            ? `Tidak ada ${recordLabel} untuk pencarian ini.`
                            : `Belum ada ${recordLabel}.`
                        }}
                      </p>
                    </div>
                  </template>

                  <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                    <template #body="{ index }">
                      <span class="pl-row-no">{{ rowNo(index) }}</span>
                    </template>
                  </Column>

                  <template v-if="activeTab === 'barang'">
                    <Column field="inventory_nama" header="Nama" style="min-width: 12rem">
                      <template #body="{ data }">
                        <button
                          v-if="canUpdateItem"
                          type="button"
                          class="pl-link"
                          @click="openItemEdit(data)"
                        >
                          <AppHighlightText :text="data.inventory_nama || '—'" :keyword="appliedKeyword" />
                        </button>
                        <AppHighlightText
                          v-else
                          :text="data.inventory_nama || '—'"
                          :keyword="appliedKeyword"
                        />
                      </template>
                    </Column>
                    <Column field="inventory_tipe" header="Tipe" style="width: 8rem">
                      <template #body="{ data }">
                        <AppHighlightText :text="data.inventory_tipe || '—'" :keyword="appliedKeyword" />
                      </template>
                    </Column>
                    <Column field="inventory_satuan" header="Satuan" style="width: 7rem">
                      <template #body="{ data }">{{ data.inventory_satuan || '—' }}</template>
                    </Column>
                    <Column header="Stok" style="width: 7rem">
                      <template #body="{ data }">{{ formatNumber(data.inventory_stok) }}</template>
                    </Column>
                    <Column v-if="canUpdateItem" header="Aksi" style="width: 7rem">
                      <template #body="{ data }">
                        <div class="pl-actions">
                          <button
                            type="button"
                            class="pl-icon-btn"
                            aria-label="Ubah barang"
                            @click="openItemEdit(data)"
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
                  </template>

                  <template v-else-if="activeTab === 'permintaan'">
                    <Column field="inventory_nama" header="Barang" style="min-width: 12rem">
                      <template #body="{ data }">
                        <AppHighlightText :text="data.inventory_nama || '—'" :keyword="appliedKeyword" />
                      </template>
                    </Column>
                    <Column header="Qty" style="width: 6rem">
                      <template #body="{ data }">{{ formatNumber(data.inventory_permintaan_qty) }}</template>
                    </Column>
                    <Column header="Status" style="width: 8rem">
                      <template #body="{ data }">
                        <Tag
                          :value="data.inventory_permintaan_status"
                          :severity="reqSeverity(data.inventory_permintaan_status)"
                        />
                      </template>
                    </Column>
                    <Column field="inventory_permintaan_catatan" header="Catatan" style="min-width: 12rem">
                      <template #body="{ data }">
                        <AppHighlightText
                          :text="data.inventory_permintaan_catatan || '—'"
                          :keyword="appliedKeyword"
                        />
                      </template>
                    </Column>
                    <Column v-if="canDecide" header="Aksi" style="width: 7rem">
                      <template #body="{ data }">
                        <div
                          v-if="data.inventory_permintaan_status === 'diajukan'"
                          class="pl-actions"
                        >
                          <button
                            type="button"
                            class="pl-icon-btn"
                            aria-label="Setujui"
                            @click="decideReq(data, 'setujui')"
                          >
                            <i class="pi pi-check" aria-hidden="true"></i>
                          </button>
                          <button
                            type="button"
                            class="pl-icon-btn pl-icon-btn--danger"
                            aria-label="Tolak"
                            @click="decideReq(data, 'tolak')"
                          >
                            <i class="pi pi-times" aria-hidden="true"></i>
                          </button>
                        </div>
                      </template>
                    </Column>
                  </template>

                  <template v-else>
                    <Column field="inventory_nama" header="Barang" style="min-width: 12rem">
                      <template #body="{ data }">
                        <AppHighlightText :text="data.inventory_nama || '—'" :keyword="appliedKeyword" />
                      </template>
                    </Column>
                    <Column field="inventory_mutasi_tipe" header="Jenis" style="width: 7rem">
                      <template #body="{ data }">{{ data.inventory_mutasi_tipe || '—' }}</template>
                    </Column>
                    <Column header="Qty" style="width: 6rem">
                      <template #body="{ data }">{{ formatNumber(data.inventory_mutasi_qty) }}</template>
                    </Column>
                    <Column field="inventory_mutasi_catatan" header="Catatan" style="min-width: 12rem">
                      <template #body="{ data }">
                        <AppHighlightText
                          :text="data.inventory_mutasi_catatan || '—'"
                          :keyword="appliedKeyword"
                        />
                      </template>
                    </Column>
                  </template>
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
                  <span>{{ rangeText }} dari <strong>{{ tableTotal }}</strong> {{ recordLabel }}</span>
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
            </div>
          </section>
        </template>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-box'"
      :title="formTitle"
      size="form"
      maximizable
    >
      <div v-if="activeTab === 'barang'" class="inv-form-grid">
        <div class="inv-field">
          <label for="inv-nama">Nama <span class="inv-req">*</span></label>
          <InputText id="inv-nama" v-model="itemForm.inventory_nama" fluid size="small" />
        </div>
        <div class="inv-field">
          <label for="inv-tipe">Tipe</label>
          <InputText id="inv-tipe" v-model="itemForm.inventory_tipe" fluid size="small" />
        </div>
        <div class="inv-field">
          <label for="inv-satuan">Satuan</label>
          <InputText id="inv-satuan" v-model="itemForm.inventory_satuan" fluid size="small" />
        </div>
        <div v-if="formMode === 'create'" class="inv-field">
          <label for="inv-stok">Stok awal</label>
          <InputNumber id="inv-stok" v-model="itemForm.inventory_stok" :min="0" fluid size="small" />
        </div>
      </div>

      <div v-else-if="activeTab === 'permintaan'" class="inv-form-grid">
        <div class="inv-field">
          <label for="inv-req-item">Barang <span class="inv-req">*</span></label>
          <Select
            id="inv-req-item"
            v-model="reqForm.inventory_id"
            :options="itemOptions"
            option-label="inventory_nama"
            option-value="inventory_id"
            filter
            fluid
            size="small"
          />
        </div>
        <div class="inv-field">
          <label for="inv-req-qty">Jumlah <span class="inv-req">*</span></label>
          <InputNumber
            id="inv-req-qty"
            v-model="reqForm.inventory_permintaan_qty"
            :min="0.0001"
            fluid
            size="small"
          />
        </div>
        <div class="inv-field inv-field--full">
          <label for="inv-req-cat">Catatan</label>
          <Textarea id="inv-req-cat" v-model="reqForm.inventory_permintaan_catatan" rows="3" fluid />
        </div>
      </div>

      <div v-else class="inv-form-grid">
        <div class="inv-field">
          <label for="inv-mut-item">Barang <span class="inv-req">*</span></label>
          <Select
            id="inv-mut-item"
            v-model="mutForm.inventory_id"
            :options="itemOptions"
            option-label="inventory_nama"
            option-value="inventory_id"
            filter
            fluid
            size="small"
          />
        </div>
        <div class="inv-field">
          <label for="inv-mut-tipe">Jenis</label>
          <Select
            id="inv-mut-tipe"
            v-model="mutForm.inventory_mutasi_tipe"
            :options="mutasiTipeOptions"
            option-label="label"
            option-value="value"
            fluid
            size="small"
          />
        </div>
        <div class="inv-field">
          <label for="inv-mut-qty">Jumlah <span class="inv-req">*</span></label>
          <InputNumber
            id="inv-mut-qty"
            v-model="mutForm.inventory_mutasi_qty"
            :min="0"
            fluid
            size="small"
          />
        </div>
        <div class="inv-field inv-field--full">
          <label for="inv-mut-cat">Catatan</label>
          <Textarea id="inv-mut-cat" v-model="mutForm.inventory_mutasi_catatan" rows="3" fluid />
        </div>
      </div>

      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
