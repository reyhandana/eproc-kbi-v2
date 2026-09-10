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
/** Opsi katalog level instansi. */
const levelOptions = ref([]);
/** Cegah reload parent saat inisialisasi form. */
const suppressLevelChange = ref(false);
/** Form instansi. */
const form = ref({
  instansi_id: null,
  instansi_kode: '',
  instansi_nama: '',
  instansi_singkat: '',
  instansi_alamat: '',
  level_instansi_id: null,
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

/** Muat katalog level instansi. */
async function loadLevels() {
  const res = await module(MODULE_ID, 'picklist', 'level_instansi', {});
  levelOptions.value = unwrapList(res.result);
}

/** Muat picklist parent sesuai level terpilih. */
async function loadParents(excludeId) {
  const lid = form.value.level_instansi_id;
  if (!lid) {
    parentOptions.value = [];
    return;
  }
  const res = await module(MODULE_ID, 'picklist', 'parent', {
    level_instansi_id: lid,
    exclude_id: excludeId ?? form.value.instansi_id ?? null,
  });
  parentOptions.value = unwrapList(res.result);
  const pid = form.value.parent_id;
  if (pid != null && !parentOptions.value.some((p) => p.instansi_id === pid)) {
    form.value.parent_id = null;
  }
}

/** Ganti level: muat ulang induk. */
async function onLevelPicked() {
  if (suppressLevelChange.value) return;
  form.value.parent_id = null;
  await loadParents(form.value.instansi_id);
}

/** Buka form tambah. */
async function openCreate() {
  suppressLevelChange.value = true;
  form.value = {
    instansi_id: null,
    instansi_kode: '',
    instansi_nama: '',
    instansi_singkat: '',
    instansi_alamat: '',
    level_instansi_id: null,
    parent_id: null,
  };
  await loadLevels();
  parentOptions.value = [];
  suppressLevelChange.value = false;
  showForm.value = true;
}

/** Buka form ubah. */
async function openEdit(row) {
  suppressLevelChange.value = true;
  form.value = {
    instansi_id: row.instansi_id,
    instansi_kode: row.instansi_kode ?? '',
    instansi_nama: row.instansi_nama ?? '',
    instansi_singkat: row.instansi_singkat ?? '',
    instansi_alamat: row.instansi_alamat ?? '',
    level_instansi_id: row.level_instansi_id ?? null,
    parent_id: row.parent_id ?? null,
  };
  await loadLevels();
  await loadParents(row.instansi_id);
  suppressLevelChange.value = false;
  showForm.value = true;
}

/** Simpan instansi. */
async function onSave() {
  if (!form.value.level_instansi_id) {
    toast.error('Level instansi wajib dipilih.');
    return;
  }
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
          <Column field="level_instansi" header="Level" />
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
        <label for="mi-level">Level</label>
        <Select
          id="mi-level"
          v-model="form.level_instansi_id"
          :options="levelOptions"
          option-label="level_instansi"
          option-value="instansi_level_id"
          placeholder="Pilih level"
          filter
          class="w-full"
          @update:model-value="onLevelPicked"
        />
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
          filter
          class="w-full"
          :disabled="!form.level_instansi_id"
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
