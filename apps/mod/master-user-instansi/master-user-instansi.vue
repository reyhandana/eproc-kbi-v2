<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import '../_shared/eprocMasterPage.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-user-instansi';
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();
/** Metadata modul dari pohon boot. */
const auth = useAuthStore();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error halaman. */
const pageError = ref('');
/** Loading daftar. */
const loading = ref(false);
/** Baris akses. */
const rows = ref([]);
/** Total server. */
const total = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Keyword yang diterapkan. */
const appliedKeyword = ref('');
/** Filter instansi. */
const filterInstansi = ref(null);
/** Opsi instansi. */
const instansiOptions = ref([]);
/** Dialog form. */
const showForm = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Form akses. */
const form = ref({ user_id: null, instansi_id: null });
/** User picklist. */
const userOptions = ref([]);
/** Keyword user di form. */
const userKeyword = ref('');
/** Menu kebab + baris aktif. */
const rowMenuRef = ref(null);
/** Baris yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari metadata. */
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'User Instansi');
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

/** Boleh tambah akses. */
const canInsert = computed(() => can('data_insert'));
/** Boleh hapus akses manual. */
const canDelete = computed(() => can('data_delete'));
/** Boleh sinkron dari jabatan. */
const canSync = computed(() => can('data_sync_user'));
/** Tampilkan kolom aksi. */
const showRowActions = computed(() => canDelete.value || canSync.value);

/** Halaman aktif (1-based). */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Jendela nomor halaman (maks. 5). */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = pageCount.value - size + 1;
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Teks rentang baris di pager. */
const rangeText = computed(() =>
  total.value === 0 ? '0' : `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`,
);
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** Item menu kebab per baris. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (canSync.value) {
    items.push({ label: 'Sinkron dari jabatan', icon: 'pi pi-sync', command: () => onSync(r) });
  }
  if (canDelete.value && !r.from_jabatan) {
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => onDelete(r) });
  }
  return items;
});

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Nomor urut baris lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Muat daftar akses. */
async function loadRows() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'data', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
      instansi_id: filterInstansi.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Muat opsi instansi. */
async function loadInstansi() {
  const res = await module(MODULE_ID, 'picklist', 'instansi', {});
  instansiOptions.value = unwrapList(res.result);
}

/** Cari user untuk form. */
async function searchUsers() {
  const res = await module(MODULE_ID, 'picklist', 'users', { keyword: userKeyword.value });
  userOptions.value = unwrapList(res.result);
}

/** Terapkan keyword dan muat dari halaman 1. */
function handleSearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci lalu muat ulang. */
function clearKeyword() {
  keyword.value = '';
  handleSearch();
}

/** Enter di kolom cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') handleSearch();
}

/** Ganti filter instansi. */
function onFilterInstansi() {
  first.value = 0;
  void loadRows();
}

/** Pindah halaman bernomor. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti baris per halaman. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Buka menu kebab baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Buka form tambah. */
async function openCreate() {
  form.value = { user_id: null, instansi_id: filterInstansi.value };
  userKeyword.value = '';
  await searchUsers();
  showForm.value = true;
}

/** Simpan akses. */
async function onSave() {
  saving.value = true;
  try {
    await module(MODULE_ID, 'data', 'insert', { ...form.value });
    toast.success('Akses ditambahkan');
    showForm.value = false;
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus akses manual. */
async function onDelete(row) {
  const ok = await confirm({ title: 'Hapus akses instansi?', text: row.nama, icon: 'warning' });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'data', 'delete', { user_id: row.user_id, instansi_id: row.instansi_id });
    toast.success('Akses dihapus');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Sinkron dari jabatan. */
async function onSync(row) {
  try {
    await module(MODULE_ID, 'data', 'sync_user', { user_id: row.user_id });
    toast.success('Disinkron dari jabatan');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

onMounted(async () => {
  try {
    await loadInstansi();
    await loadRows();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
});
</script>

<template>
  <div class="module-master-user-instansi">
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
              :loading="loading"
              @click="loadRows"
            />
            <Button
              v-if="canInsert"
              label="Tambah"
              icon="pi pi-plus"
              size="small"
              class="pl-add"
              @click="openCreate"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <section class="pl-filters">
          <div class="pl-filter">
            <label for="mui-f-ins">Instansi</label>
            <Select
              id="mui-f-ins"
              v-model="filterInstansi"
              :options="instansiOptions"
              option-label="instansi_nama"
              option-value="instansi_id"
              placeholder="Semua instansi"
              show-clear
              size="small"
              class="w-full"
              @update:model-value="onFilterInstansi"
            />
          </div>
          <div class="pl-search">
            <i class="pi pi-search" aria-hidden="true"></i>
            <input
              v-model="keyword"
              type="text"
              placeholder="Cari nama atau username…"
              aria-label="Cari nama atau username"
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

        <section class="pl-table-card">
          <div class="pl-table-scroll">
            <DataTable :value="rows" :loading="loading" data-key="row_key" lazy class="pl-table">
              <template #empty>
                <div class="pl-empty">
                  <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                  <p>Belum ada akses instansi untuk filter ini.</p>
                </div>
              </template>
              <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                <template #body="{ index }">
                  <span class="pl-row-no">{{ rowNo(index) }}</span>
                </template>
              </Column>
              <Column header="Nama" style="min-width: 12rem">
                <template #body="{ data }">
                  <AppHighlightText :text="data.nama || '—'" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column header="Username" style="min-width: 9rem">
                <template #body="{ data }">
                  <AppHighlightText :text="data.username || '—'" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column header="Instansi" style="min-width: 10rem">
                <template #body="{ data }">
                  {{ data.instansi_nama || '—' }}
                </template>
              </Column>
              <Column header="Sumber" style="width: 7.5rem">
                <template #body="{ data }">
                  <span class="pl-bool" :class="data.from_jabatan ? 'pl-bool--info' : 'pl-bool--no'">
                    {{ data.from_jabatan ? 'Jabatan' : 'Manual' }}
                  </span>
                </template>
              </Column>
              <Column v-if="showRowActions" header="Aksi" style="width: 7rem">
                <template #body="{ data }">
                  <div class="pl-actions">
                    <button
                      v-if="canSync"
                      type="button"
                      class="pl-icon-btn"
                      aria-label="Sinkron dari jabatan"
                      @click="onSync(data)"
                    >
                      <i class="pi pi-sync" aria-hidden="true"></i>
                    </button>
                    <button
                      v-if="canDelete && !data.from_jabatan"
                      type="button"
                      class="pl-icon-btn pl-icon-btn--danger"
                      aria-label="Hapus"
                      @click="onDelete(data)"
                    >
                      <i class="pi pi-trash" aria-hidden="true"></i>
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
              <span>{{ rangeText }} dari <strong>{{ total }}</strong> akses</span>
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
      </div>
    </div>

    <AppModalDialog v-model:visible="showForm" variant="primary" icon="pi pi-user-plus" title="Tambah akses instansi" size="md">
      <div class="mui-field">
        <label for="mui-ukw">Cari pengguna</label>
        <div class="flex gap-2 align-items-center">
          <InputText id="mui-ukw" v-model="userKeyword" size="small" class="w-full" @keyup.enter="searchUsers" />
          <Button icon="pi pi-search" size="small" aria-label="Cari" @click="searchUsers" />
        </div>
      </div>
      <div class="mui-field">
        <label for="mui-user">Pengguna</label>
        <Select
          id="mui-user"
          v-model="form.user_id"
          :options="userOptions"
          option-label="nama"
          option-value="user_id"
          size="small"
          class="w-full"
        />
      </div>
      <div class="mui-field">
        <label for="mui-ins">Instansi</label>
        <Select
          id="mui-ins"
          v-model="form.instansi_id"
          :options="instansiOptions"
          option-label="instansi_nama"
          option-value="instansi_id"
          size="small"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" size="small" :loading="saving" @click="onSave" />
      </template>
    </AppModalDialog>
  </div>
</template>

<style scoped>
.mui-field {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-bottom: 0.85rem;
}

.mui-field label {
  font-size: 0.8rem;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}
</style>
