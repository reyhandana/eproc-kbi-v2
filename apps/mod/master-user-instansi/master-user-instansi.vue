<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableSearchBar from '@/components/ui/AppTableSearchBar.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';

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
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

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

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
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

/** Ganti filter instansi. */
function onFilterInstansi() {
  first.value = 0;
  void loadRows();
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

/** Paginator. */
function onPage(event) {
  onPaginatorPage(event, loadRows);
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
  <div class="module-master-user-instansi" style="font-size: var(--fw-font-size-md)">
    <Card>
      <template #title>
        <span class="inline-flex align-items-center gap-2">
          <i class="ti ti-user-check" aria-hidden="true" />
          User Instansi
        </span>
      </template>
      <template #content>
        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <AppTable :items="rows" :loading="loading" data-key="row_key" :fill-viewport="false">
          <template #toolbar>
            <AppTableToolbar>
              <AppTableSearchBar :loading="loading" :show-filter="false" @search="handleSearch">
                <template #search>
                  <Select
                    v-model="filterInstansi"
                    :options="instansiOptions"
                    option-label="instansi_nama"
                    option-value="instansi_id"
                    placeholder="Semua instansi"
                    show-clear
                    size="small"
                    style="min-width: 10rem"
                    @update:model-value="onFilterInstansi"
                  />
                  <IconField>
                    <InputIcon class="pi pi-search" />
                    <InputText
                      v-model="keyword"
                      size="small"
                      placeholder="Cari nama atau username…"
                      style="min-width: 12rem; max-width: 20rem"
                      @keyup.enter="handleSearch"
                    />
                  </IconField>
                </template>
                <template #actions>
                  <Button
                    icon="pi pi-refresh"
                    severity="secondary"
                    outlined
                    rounded
                    size="small"
                    aria-label="Muat ulang"
                    :loading="loading"
                    @click="loadRows"
                  />
                  <Button
                    v-if="can('data_insert')"
                    label="Tambah"
                    icon="pi pi-plus"
                    size="small"
                    @click="openCreate"
                  />
                </template>
              </AppTableSearchBar>
            </AppTableToolbar>
          </template>

          <Column field="nama" header="Nama" />
          <Column field="username" header="Username" />
          <Column field="instansi_nama" header="Instansi" />
          <Column header="Sumber" style="width: 7rem">
            <template #body="{ data }">
              <Tag v-if="data.from_jabatan" value="Jabatan" severity="info" />
              <Tag v-else value="Manual" severity="secondary" />
            </template>
          </Column>
          <Column header="" style="width: 6.5rem" body-class="text-right">
            <template #body="{ data }">
              <Button
                v-if="can('data_sync_user')"
                icon="pi pi-sync"
                text
                rounded
                size="small"
                aria-label="Sinkron"
                @click="onSync(data)"
              />
              <Button
                v-if="can('data_delete') && !data.from_jabatan"
                icon="pi pi-trash"
                text
                rounded
                size="small"
                severity="danger"
                aria-label="Hapus"
                @click="onDelete(data)"
              />
            </template>
          </Column>

          <template #footer>
            <AppPaginatorBar
              :first="first"
              :rows="limit"
              :total-records="total"
              :rows-per-page-options="rowsPerPageOptions"
              record-label="akses"
              @page="onPage"
            />
          </template>
        </AppTable>
      </template>
    </Card>

    <AppModalDialog v-model:visible="showForm" variant="primary" title="Tambah akses instansi" size="md">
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
