<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './master-level.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-level';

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
/** Baris jenjang. */
const rows = ref([]);
/** Keyword pencarian. */
const keyword = ref('');
/** Opsi filter level instansi. */
const levelOptions = ref([]);
/** Level instansi terpilih. */
const curLevelInstansiId = ref(null);
/** Dialog form. */
const showForm = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Form jenjang unit. */
const form = ref({
  organisasi_level_id: null,
  instansi_level_id: null,
  organisasi_level_nama: '',
  organisasi_level_jabatan: '',
  organisasi_level_sort: 1,
});

// ============================================================
// HELPERS
// ============================================================
/** Payload result: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Urutan berikutnya setelah baris terakhir. */
function nextSort() {
  const max = rows.value.reduce((acc, r) => Math.max(acc, Number(r.organisasi_level_sort) || 0), 0);
  return max + 1;
}

/** Muat katalog level instansi untuk filter. */
async function loadLevelOptions() {
  const res = await module(MODULE_ID, 'picklist', 'level_instansi', {});
  levelOptions.value = unwrapList(res.result);
  if (!curLevelInstansiId.value && levelOptions.value.length) {
    curLevelInstansiId.value = levelOptions.value[0].instansi_level_id;
  }
}

/** Muat jenjang untuk level instansi terpilih. */
async function loadRows() {
  if (!curLevelInstansiId.value) {
    rows.value = [];
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'data', 'list', {
      instansi_level_id: curLevelInstansiId.value,
      keyword: keyword.value,
    });
    rows.value = unwrapList(res.result);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
  } finally {
    loading.value = false;
  }
}

/** Buka form tambah. */
function openCreate() {
  if (!curLevelInstansiId.value) {
    toast.error('Pilih level instansi terlebih dahulu.');
    return;
  }
  form.value = {
    organisasi_level_id: null,
    instansi_level_id: curLevelInstansiId.value,
    organisasi_level_nama: '',
    organisasi_level_jabatan: '',
    organisasi_level_sort: nextSort(),
  };
  showForm.value = true;
}

/** Buka form ubah. */
function openEdit(row) {
  form.value = {
    organisasi_level_id: row.organisasi_level_id,
    instansi_level_id: row.instansi_level_id ?? curLevelInstansiId.value,
    organisasi_level_nama: row.organisasi_level_nama ?? row.level_nama ?? '',
    organisasi_level_jabatan: row.organisasi_level_jabatan ?? row.level_jabatan ?? '',
    organisasi_level_sort: Number(row.organisasi_level_sort ?? row.level_sort ?? 1),
  };
  showForm.value = true;
}

/** Simpan jenjang. */
async function onSave() {
  if (!String(form.value.organisasi_level_nama || '').trim()) {
    toast.error('Nama level wajib diisi.');
    return;
  }
  saving.value = true;
  try {
    const action = form.value.organisasi_level_id ? 'update' : 'insert';
    await module(MODULE_ID, 'data', action, { ...form.value });
    toast.success(form.value.organisasi_level_id ? 'Jenjang diubah' : 'Jenjang ditambahkan');
    showForm.value = false;
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus jenjang setelah konfirmasi. */
async function onDelete(row) {
  const ok = await confirm({
    title: 'Hapus jenjang?',
    text: row.organisasi_level_nama || row.level_nama,
    icon: 'warning',
  });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'data', 'delete', { organisasi_level_id: row.organisasi_level_id });
    toast.success('Jenjang dihapus');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(curLevelInstansiId, () => {
  void loadRows();
});

onMounted(async () => {
  try {
    await loadLevelOptions();
    await loadRows();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
});
</script>

<template>
  <div class="module-master-level">
    <div class="drc-shell">
      <div class="drc-shell-header">
        <div>
          <h2 class="ml-title">Level</h2>
          <p class="ml-muted">Jenjang unit kerja per level instansi (Direksi sampai Subbagian).</p>
        </div>
        <div class="flex gap-2 align-items-center flex-wrap">
          <Select
            v-model="curLevelInstansiId"
            :options="levelOptions"
            option-label="level_instansi"
            option-value="instansi_level_id"
            placeholder="Level instansi"
            class="ml-filter"
          />
          <InputText
            v-model="keyword"
            placeholder="Cari jenjang…"
            @keyup.enter="loadRows"
          />
          <Button icon="pi pi-search" aria-label="Cari" @click="loadRows" />
          <Button
            v-if="can('data_insert')"
            label="Tambah"
            icon="pi pi-plus"
            :disabled="!curLevelInstansiId"
            @click="openCreate"
          />
        </div>
      </div>
      <div class="drc-shell-body">
        <AppPageAlert v-if="pageError" :message="pageError" />
        <DataTable :value="rows" :loading="loading" data-key="organisasi_level_id" striped-rows size="small">
          <Column field="organisasi_level_nama" header="Level" />
          <Column field="organisasi_level_jabatan" header="Level jabatan" />
          <Column field="organisasi_level_sort" header="Urutan" style="width: 7rem" />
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
        <span class="ml-muted">{{ rows.length }} jenjang</span>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-sitemap"
      :title="form.organisasi_level_id ? 'Ubah jenjang' : 'Tambah jenjang'"
      size="md"
    >
      <div class="ml-field">
        <label for="ml-nama">Level</label>
        <InputText id="ml-nama" v-model="form.organisasi_level_nama" class="w-full" />
      </div>
      <div class="ml-field">
        <label for="ml-jab">Level jabatan</label>
        <InputText id="ml-jab" v-model="form.organisasi_level_jabatan" class="w-full" />
      </div>
      <div class="ml-field">
        <label for="ml-sort">Urutan</label>
        <InputNumber
          id="ml-sort"
          v-model="form.organisasi_level_sort"
          :min="0"
          :use-grouping="false"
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
