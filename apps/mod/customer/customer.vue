<script setup>
/**
 * Modul customer — master mitra/pelanggan non-vendor.
 */
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './customer.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'customer';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
/** Paginasi tabel. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Error halaman. */
const pageError = ref('');
/** Loading list. */
const loading = ref(false);
/** Flag tenant. */
const customerEnabled = ref(false);
/** Baris tabel. */
const tableRows = ref([]);
/** Total record. */
const tableTotal = ref(0);
/** Keyword input. */
const keyword = ref('');
/** Keyword diterapkan. */
const appliedKeyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Mode form. */
const formMode = ref('create');
/** Saving. */
const saving = ref(false);

/** Form mitra. */
const form = reactive({
  customer_id: null,
  customer_nama: '',
  customer_alamat: '',
  customer_kontak: '',
});

/** Boleh tambah. */
const canInsert = computed(() => can('customer_insert') && customerEnabled.value);

/** Payload list. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Muat flag. */
async function loadMeta() {
  const res = await module(MODULE_ID, 'data', 'list', {});
  customerEnabled.value = Boolean((res.result ?? {}).customer_enabled);
}

/** Muat daftar. */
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
    const res = await module(MODULE_ID, 'customer', 'list', {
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

/** Terapkan pencarian. */
function applyFilter() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadList();
}

/** Boot. */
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

/** Simpan. */
async function saveForm() {
  saving.value = true;
  try {
    const payload = {
      customer_id: form.customer_id,
      customer_nama: form.customer_nama,
      customer_alamat: form.customer_alamat,
      customer_kontak: form.customer_kontak,
    };
    const res = formMode.value === 'create'
      ? await module(MODULE_ID, 'customer', 'insert', payload)
      : await module(MODULE_ID, 'customer', 'update', payload);
    toast.success(res?.message || 'Tersimpan.');
    showForm.value = false;
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus. */
async function deleteRow(row) {
  const ok = await confirm('Hapus mitra?', 'Data akan dihapus permanen.');
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'customer', 'delete', { customer_id: row.customer_id });
    toast.success(res?.message || 'Mitra dihapus.');
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Paginator. */
async function onPage(event) {
  onPaginatorPage(event);
  await loadList();
}

onMounted(() => {
  boot();
});
</script>

<template>
  <div class="module-customer" :class="{ 'fw-dialog-host': showForm }">
    <EprocDomainCard
      title="Mitra / Customer"
      description="Master mitra atau pelanggan non-vendor — terpisah dari penyedia tender."
      icon="ti ti-users"
    >
      <template #actions>
        <Tag v-if="!customerEnabled" value="Customer nonaktif" severity="warn" />
        <Button v-if="canInsert" label="Tambah mitra" icon="pi pi-plus" size="small" @click="openCreate" />
      </template>

      <AppPageAlert v-if="pageError" class="mb-3">{{ pageError }}</AppPageAlert>
      <Message v-if="!customerEnabled && !pageError" severity="warn" :closable="false" class="mb-3">
        Master mitra nonaktif. Aktifkan di Konfigurasi Mesin Pengadaan bila organisasi ini
        mengelola relasi non-vendor.
      </Message>

      <AppTable
        v-if="customerEnabled"
        :items="tableRows"
        :loading="loading"
        data-key="customer_id"
        :fill-viewport="false"
      >
        <template #toolbar>
          <AppTableToolbar>
            <AppTableSearchBar :loading="loading" :show-filter="false" @search="applyFilter">
              <template #search>
                <IconField>
                  <InputIcon class="pi pi-search" />
                  <InputText
                    id="cst-kw"
                    v-model="keyword"
                    size="small"
                    placeholder="Nama, kontak, atau alamat…"
                    style="min-width: 12rem; max-width: 22rem"
                    @keyup.enter="applyFilter"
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
                  @click="loadList"
                />
              </template>
            </AppTableSearchBar>
          </AppTableToolbar>
        </template>
        <Column field="customer_nama" header="Nama">
          <template #body="{ data }">
            <AppHighlightText :text="data.customer_nama" :keyword="appliedKeyword" />
          </template>
        </Column>
        <Column field="customer_kontak" header="Kontak" />
        <Column field="customer_alamat" header="Alamat" />
        <Column header="" style="width: 8rem">
          <template #body="{ data }">
            <Button
              v-if="can('customer_update')"
              icon="pi pi-pencil"
              text
              rounded
              aria-label="Ubah mitra"
              @click="openEdit(data)"
            />
            <Button
              v-if="can('customer_delete')"
              icon="pi pi-trash"
              text
              rounded
              severity="danger"
              aria-label="Hapus mitra"
              @click="deleteRow(data)"
            />
          </template>
        </Column>
        <template #footer>
          <AppPaginatorBar
            :first="first"
            :rows="limit"
            :total-records="tableTotal"
            :rows-per-page-options="rowsPerPageOptions"
            @page="onPage"
          />
        </template>
      </AppTable>
    </EprocDomainCard>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-user"
      :title="formMode === 'create' ? 'Tambah mitra' : 'Ubah mitra'"
      size="form"
    >
      <div class="cst-form-grid">
        <div class="cst-field">
          <label for="cst-nama">Nama</label>
          <InputText id="cst-nama" v-model="form.customer_nama" fluid />
        </div>
        <div class="cst-field">
          <label for="cst-kontak">Kontak</label>
          <InputText id="cst-kontak" v-model="form.customer_kontak" fluid />
        </div>
        <div class="cst-field">
          <label for="cst-alamat">Alamat</label>
          <Textarea id="cst-alamat" v-model="form.customer_alamat" rows="3" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
