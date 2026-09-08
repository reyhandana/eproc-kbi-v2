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
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './master-instansi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-instansi';

// Dispatcher API + RBAC + toast
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat daftar. */
const loading = ref(false);
/** Baris tabel instansi. */
const rows = ref([]);
/** Keyword pencarian. */
const keyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Opsi parent instansi. */
const parentOptions = ref([]);
/** Form instansi. */
const form = ref({
  instansi_id: null,
  instansi_kode: '',
  instansi_nama: '',
  instansi_singkat: '',
  instansi_alamat: '',
  parent_id: null,
});

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Muat daftar instansi. */
async function loadRows() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', { keyword: keyword.value });
    rows.value = unwrapList(res.result);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
  } finally {
    loading.value = false;
  }
}

/** Muat picklist parent. */
async function loadParents(excludeId) {
  const res = await module(MODULE_ID, 'picklist', 'parent', { exclude_id: excludeId ?? null });
  parentOptions.value = unwrapList(res.result);
}

/** Buka form tambah. */
async function openCreate() {
  form.value = {
    instansi_id: null,
    instansi_kode: '',
    instansi_nama: '',
    instansi_singkat: '',
    instansi_alamat: '',
    parent_id: null,
  };
  await loadParents(null);
  showForm.value = true;
}

/** Buka form ubah. */
async function openEdit(row) {
  form.value = {
    instansi_id: row.instansi_id,
    instansi_kode: row.instansi_kode ?? '',
    instansi_nama: row.instansi_nama ?? '',
    instansi_singkat: row.instansi_singkat ?? '',
    instansi_alamat: row.instansi_alamat ?? '',
    parent_id: row.parent_id ?? null,
  };
  await loadParents(row.instansi_id);
  showForm.value = true;
}

/** Simpan instansi. */
async function onSave() {
  saving.value = true;
  try {
    const action = form.value.instansi_id ? 'update' : 'insert';
    await module(MODULE_ID, 'data', action, { ...form.value });
    toast.success(form.value.instansi_id ? 'Instansi diubah' : 'Instansi ditambahkan');
    showForm.value = false;
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus instansi setelah konfirmasi. */
async function onDelete(row) {
  const ok = await confirm({
    title: 'Hapus instansi?',
    text: row.instansi_nama,
    icon: 'warning',
  });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'data', 'delete', { instansi_id: row.instansi_id });
    toast.success('Instansi dihapus');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

onMounted(() => {
  void loadRows();
});
</script>

<template>
  <div class="module-master-instansi">
    <div class="drc-shell">
      <div class="drc-shell-header">
        <div>
          <h2 class="mi-title">Instansi</h2>
          <p class="mi-muted">Akar struktur organisasi per tenant.</p>
        </div>
        <div class="flex gap-2 align-items-center">
          <InputText
            v-model="keyword"
            placeholder="Cari kode atau nama…"
            @keyup.enter="loadRows"
          />
          <Button icon="pi pi-search" aria-label="Cari" @click="loadRows" />
          <Button
            v-if="can('data_insert')"
            label="Tambah"
            icon="pi pi-plus"
            @click="openCreate"
          />
        </div>
      </div>
      <div class="drc-shell-body">
        <AppPageAlert v-if="pageError" :message="pageError" />
        <DataTable :value="rows" :loading="loading" data-key="instansi_id" striped-rows size="small">
          <Column field="instansi_kode" header="Kode" />
          <Column field="instansi_nama" header="Nama" />
          <Column field="instansi_singkat" header="Singkat" />
          <Column field="level_instansi" header="Tier" />
          <Column field="parent_nama" header="Induk" />
          <Column header="" style="width: 8rem">
            <template #body="{ data }">
              <Button
                v-if="can('data_update')"
                icon="pi pi-pencil"
                text
                rounded
                aria-label="Ubah"
                @click="openEdit(data)"
              />
              <Button
                v-if="can('data_delete')"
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
        <span class="mi-muted">{{ rows.length }} instansi</span>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-building"
      :title="form.instansi_id ? 'Ubah instansi' : 'Tambah instansi'"
      size="form"
    >
      <div class="mi-field">
        <label for="mi-kode">Kode</label>
        <InputText id="mi-kode" v-model="form.instansi_kode" class="w-full" />
      </div>
      <div class="mi-field">
        <label for="mi-nama">Nama</label>
        <InputText id="mi-nama" v-model="form.instansi_nama" class="w-full" />
      </div>
      <div class="mi-field">
        <label for="mi-singkat">Nama singkat</label>
        <InputText id="mi-singkat" v-model="form.instansi_singkat" class="w-full" />
      </div>
      <div class="mi-field">
        <label for="mi-parent">Induk (opsional)</label>
        <Select
          id="mi-parent"
          v-model="form.parent_id"
          :options="parentOptions"
          option-label="instansi_nama"
          option-value="instansi_id"
          placeholder="Tanpa induk"
          show-clear
          class="w-full"
        />
      </div>
      <div class="mi-field">
        <label for="mi-alamat">Alamat</label>
        <Textarea id="mi-alamat" v-model="form.instansi_alamat" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showForm = false" />
        <Button label="Simpan" :loading="saving" @click="onSave" />
      </template>
    </AppModalDialog>
  </div>
</template>
