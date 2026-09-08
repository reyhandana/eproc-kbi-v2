<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './master-user-instansi.css';

const MODULE_ID = 'master-user-instansi';
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Error halaman. */
const pageError = ref('');
/** Loading. */
const loading = ref(false);
/** Baris. */
const rows = ref([]);
/** Total. */
const total = ref(0);
/** Keyword. */
const keyword = ref('');
/** Filter instansi. */
const filterInstansi = ref(null);
/** Opsi instansi. */
const instansiOptions = ref([]);
/** Dialog. */
const showForm = ref(false);
/** Saving. */
const saving = ref(false);
/** Form. */
const form = ref({ user_id: null, instansi_id: null });
/** User picklist. */
const userOptions = ref([]);
/** Keyword user. */
const userKeyword = ref('');

/** Unwrap list. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Muat daftar. */
async function loadRows() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'data', 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value,
      instansi_id: filterInstansi.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat instansi. */
async function loadInstansi() {
  const res = await module(MODULE_ID, 'picklist', 'instansi', {});
  instansiOptions.value = unwrapList(res.result);
}

/** Cari user. */
async function searchUsers() {
  const res = await module(MODULE_ID, 'picklist', 'users', { keyword: userKeyword.value });
  userOptions.value = unwrapList(res.result);
}

/** Buka form. */
async function openCreate() {
  form.value = { user_id: null, instansi_id: filterInstansi.value };
  userKeyword.value = '';
  await searchUsers();
  showForm.value = true;
}

/** Simpan. */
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

/** Hapus. */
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

/** Sync. */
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
  await loadInstansi();
  await loadRows();
});
</script>

<template>
  <div class="module-master-user-instansi">
    <div class="drc-shell">
      <div class="drc-shell-header">
        <div>
          <h2 class="mui-title">User Instansi</h2>
          <p class="mui-muted">Cakupan instansi per pengguna.</p>
        </div>
        <div class="flex gap-2 align-items-center">
          <Select
            v-model="filterInstansi"
            :options="instansiOptions"
            option-label="instansi_nama"
            option-value="instansi_id"
            placeholder="Semua instansi"
            show-clear
            class="w-14rem"
            @change="loadRows"
          />
          <InputText v-model="keyword" placeholder="Cari…" @keyup.enter="loadRows" />
          <Button icon="pi pi-search" aria-label="Cari" @click="loadRows" />
          <Button v-if="can('data_insert')" label="Tambah" icon="pi pi-plus" @click="openCreate" />
        </div>
      </div>
      <div class="drc-shell-body">
        <AppPageAlert v-if="pageError" :message="pageError" />
        <DataTable :value="rows" :loading="loading" data-key="row_key" striped-rows size="small">
          <Column field="nama" header="Nama" />
          <Column field="username" header="Username" />
          <Column field="instansi_nama" header="Instansi" />
          <Column header="Sumber">
            <template #body="{ data }">
              <Tag v-if="data.from_jabatan" value="Jabatan" severity="info" />
              <Tag v-else value="Manual" severity="secondary" />
            </template>
          </Column>
          <Column style="width: 8rem">
            <template #body="{ data }">
              <Button
                v-if="can('data_sync_user')"
                icon="pi pi-sync"
                text
                rounded
                aria-label="Sinkron"
                @click="onSync(data)"
              />
              <Button
                v-if="can('data_delete') && !data.from_jabatan"
                icon="pi pi-trash"
                text
                rounded
                severity="danger"
                aria-label="Hapus"
                @click="onDelete(data)"
              />
            </template>
          </Column>
        </DataTable>
      </div>
      <div class="drc-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          @page="onPaginatorPage($event, loadRows)"
        />
      </div>
    </div>

    <AppModalDialog v-model:visible="showForm" variant="primary" title="Tambah akses instansi" size="md">
      <div class="mui-field">
        <label>Cari pengguna</label>
        <div class="flex gap-2">
          <InputText v-model="userKeyword" class="w-full" @keyup.enter="searchUsers" />
          <Button icon="pi pi-search" aria-label="Cari" @click="searchUsers" />
        </div>
      </div>
      <div class="mui-field">
        <label>Pengguna</label>
        <Select v-model="form.user_id" :options="userOptions" option-label="nama" option-value="user_id" class="w-full" />
      </div>
      <div class="mui-field">
        <label>Instansi</label>
        <Select
          v-model="form.instansi_id"
          :options="instansiOptions"
          option-label="instansi_nama"
          option-value="instansi_id"
          class="w-full"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
        <Button label="Simpan" :loading="saving" @click="onSave" />
      </template>
    </AppModalDialog>
  </div>
</template>
