<script setup>
/**
 * Modul customer — master mitra/pelanggan non-vendor (layout pl-page).
 */
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import '../_shared/eprocMasterPage.css';
import './customer.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'customer';

// Dispatcher API + RBAC + toast + formatter + metadata modul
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
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
/** Paginasi tabel server-side. */
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

/** Error halaman. */
const pageError = ref('');
/** Loading list. */
const loading = ref(false);
/** Flag tenant: master mitra aktif. */
const customerEnabled = ref(false);
/** Baris tabel. */
const tableRows = ref([]);
/** Total record. */
const tableTotal = ref(0);
/** Keyword input. */
const keyword = ref('');
/** Keyword diterapkan ke API + highlight. */
const appliedKeyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Sedang menyimpan. */
const saving = ref(false);
/** Menu kebab + baris aktif. */
const rowMenuRef = ref(null);
/** Baris yang menu kebab-nya sedang dibuka. */
const menuRow = ref(null);

/** Form mitra. */
const form = reactive({
  customer_id: null,
  customer_nama: '',
  customer_alamat: '',
  customer_kontak: '',
});

/** Boleh tambah. */
const canInsert = computed(() => can('customer_insert') && customerEnabled.value);
/** Boleh ubah. */
const canUpdate = computed(() => can('customer_update') && customerEnabled.value);
/** Boleh hapus. */
const canDelete = computed(() => can('customer_delete') && customerEnabled.value);
/** Tampilkan kolom aksi. */
const showRowActions = computed(() => canUpdate.value || canDelete.value);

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
const pageTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Mitra / Customer');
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
/** Item menu kebab per baris. */
const rowMenuItems = computed(() => {
  const r = menuRow.value;
  if (!r) return [];
  const items = [];
  if (canUpdate.value) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openEdit(r) });
  }
  if (canDelete.value) {
    items.push({
      label: 'Hapus',
      icon: 'pi pi-trash',
      class: 'pl-menu-danger',
      command: () => deleteRow(r),
    });
  }
  return items;
});

/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Nomor urut baris lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Muat flag customer_enabled. */
async function loadMeta() {
  const res = await api('data', 'list', {});
  customerEnabled.value = Boolean((res.result ?? {}).customer_enabled);
}

/** Muat daftar mitra. */
async function loadList() {
  if (!customerEnabled.value) {
    tableRows.value = [];
    tableTotal.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await api('customer', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
    });
    tableRows.value = unwrapList(res.result);
    tableTotal.value = Number(res.total ?? res.result?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    tableRows.value = [];
  } finally {
    loading.value = false;
  }
}

/** Terapkan pencarian dari input. */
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

/** Boot halaman. */
async function boot() {
  pageError.value = '';
  try {
    if (!can('data_list')) {
      pageError.value = 'Anda tidak memiliki izin untuk melihat mitra.';
      return;
    }
    await loadMeta();
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Buka form baru. */
function openCreate() {
  formMode.value = 'create';
  form.customer_id = null;
  form.customer_nama = '';
  form.customer_alamat = '';
  form.customer_kontak = '';
  showForm.value = true;
}

/** Buka ubah. */
function openEdit(row) {
  formMode.value = 'edit';
  form.customer_id = row.customer_id;
  form.customer_nama = row.customer_nama || '';
  form.customer_alamat = row.customer_alamat || '';
  form.customer_kontak = row.customer_kontak || '';
  showForm.value = true;
}

/** Buka menu kebab baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  rowMenuRef.value?.toggle(event);
}

/** Simpan form. */
async function saveForm() {
  saving.value = true;
  try {
    const payload = {
      customer_id: form.customer_id,
      customer_nama: form.customer_nama,
      customer_alamat: form.customer_alamat,
      customer_kontak: form.customer_kontak,
    };
    const res =
      formMode.value === 'create'
        ? await api('customer', 'insert', payload)
        : await api('customer', 'update', payload);
    toast.success(res?.message || 'Tersimpan.');
    showForm.value = false;
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus mitra. */
async function deleteRow(row) {
  const ok = await confirmDelete('Hapus mitra?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    const res = await api('customer', 'delete', { customer_id: row.customer_id });
    toast.success(res?.message || 'Mitra dihapus.');
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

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
  <div class="module-customer" :class="{ 'fw-dialog-host': showForm }">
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
              :disabled="!customerEnabled"
              @click="loadList"
            />
            <Button
              v-if="canInsert"
              label="Tambah mitra"
              icon="pi pi-plus"
              size="small"
              class="pl-add"
              @click="openCreate"
            />
          </div>
        </header>

        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <Message v-if="!customerEnabled && !pageError" severity="warn" :closable="false">
          Master mitra nonaktif. Aktifkan di Konfigurasi Mesin Pengadaan bila organisasi ini
          mengelola relasi non-vendor.
        </Message>

        <template v-if="customerEnabled">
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
                placeholder="Cari nama, kontak, atau alamat…"
                aria-label="Cari nama, kontak, atau alamat"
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
              <DataTable
                :value="tableRows"
                :loading="loading"
                data-key="customer_id"
                lazy
                class="pl-table"
              >
                <template #empty>
                  <div class="pl-empty">
                    <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                    <p>
                      {{
                        appliedKeyword
                          ? 'Tidak ada mitra untuk pencarian ini.'
                          : 'Belum ada mitra.'
                      }}
                    </p>
                  </div>
                </template>
                <Column header="No" style="width: 3.25rem" header-class="text-center" body-class="text-center">
                  <template #body="{ index }">
                    <span class="pl-row-no">{{ rowNo(index) }}</span>
                  </template>
                </Column>
                <Column field="customer_nama" header="Nama" style="min-width: 12rem">
                  <template #body="{ data }">
                    <button
                      v-if="canUpdate"
                      type="button"
                      class="pl-link"
                      @click="openEdit(data)"
                    >
                      <AppHighlightText :text="data.customer_nama || '—'" :keyword="appliedKeyword" />
                    </button>
                    <AppHighlightText
                      v-else
                      :text="data.customer_nama || '—'"
                      :keyword="appliedKeyword"
                    />
                  </template>
                </Column>
                <Column field="customer_kontak" header="Kontak" style="min-width: 10rem">
                  <template #body="{ data }">
                    <AppHighlightText
                      :text="data.customer_kontak || '—'"
                      :keyword="appliedKeyword"
                    />
                  </template>
                </Column>
                <Column field="customer_alamat" header="Alamat" style="min-width: 14rem">
                  <template #body="{ data }">
                    <AppHighlightText
                      :text="data.customer_alamat || '—'"
                      :keyword="appliedKeyword"
                    />
                  </template>
                </Column>
                <Column v-if="showRowActions" header="Aksi" style="width: 7rem">
                  <template #body="{ data }">
                    <div class="pl-actions">
                      <button
                        v-if="canUpdate"
                        type="button"
                        class="pl-icon-btn"
                        aria-label="Ubah mitra"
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
                <span>{{ rangeText }} dari <strong>{{ tableTotal }}</strong> mitra</span>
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
        </template>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-user'"
      :title="formMode === 'create' ? 'Tambah mitra' : 'Ubah mitra'"
      size="form"
      maximizable
    >
      <div class="cst-form-grid">
        <div class="cst-field">
          <label for="cst-nama">Nama <span class="cst-req">*</span></label>
          <InputText id="cst-nama" v-model="form.customer_nama" fluid size="small" />
        </div>
        <div class="cst-field">
          <label for="cst-kontak">Kontak</label>
          <InputText id="cst-kontak" v-model="form.customer_kontak" fluid size="small" />
        </div>
        <div class="cst-field cst-field--full">
          <label for="cst-alamat">Alamat</label>
          <Textarea id="cst-alamat" v-model="form.customer_alamat" rows="3" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
