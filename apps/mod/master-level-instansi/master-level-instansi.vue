<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './master-level-instansi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-level-instansi';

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
/** Baris katalog. */
const rows = ref([]);
/** Keyword pencarian. */
const keyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Form level instansi. */
const form = ref({
  instansi_level_id: null,
  instansi_level_nama: '',
  instansi_level_keterangan: '',
  instansi_level_sort: 1,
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
  const max = rows.value.reduce((acc, r) => Math.max(acc, Number(r.instansi_level_sort) || 0), 0);
  return max + 1;
}

/** Muat daftar katalog. */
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

/** Buka form tambah. */
function openCreate() {
  form.value = {
    instansi_level_id: null,
    instansi_level_nama: '',
    instansi_level_keterangan: '',
    instansi_level_sort: nextSort(),
  };
  showForm.value = true;
}

/** Buka form ubah. */
function openEdit(row) {
  form.value = {
    instansi_level_id: row.instansi_level_id,
    instansi_level_nama: row.instansi_level_nama ?? row.level_instansi ?? '',
    instansi_level_keterangan: row.instansi_level_keterangan ?? row.keterangan ?? '',
    instansi_level_sort: Number(row.instansi_level_sort ?? row.sort ?? 1),
  };
  showForm.value = true;
}

/** Simpan katalog. */
async function onSave() {
  if (!String(form.value.instansi_level_nama || '').trim()) {
    toast.error('Nama level wajib diisi.');
    return;
  }
  saving.value = true;
  try {
    const action = form.value.instansi_level_id ? 'update' : 'insert';
    await module(MODULE_ID, 'data', action, { ...form.value });
    toast.success(form.value.instansi_level_id ? 'Level instansi diubah' : 'Level instansi ditambahkan');
    showForm.value = false;
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus katalog setelah konfirmasi. */
async function onDelete(row) {
  const ok = await confirm({
    title: 'Hapus level instansi?',
    text: row.instansi_level_nama || row.level_instansi,
    icon: 'warning',
  });
  if (!ok) return;
  try {
    await module(MODULE_ID, 'data', 'delete', { instansi_level_id: row.instansi_level_id });
    toast.success('Level instansi dihapus');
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
  <div class="module-master-level-instansi">
    <div class="drc-shell">
      <div class="drc-shell-header">
        <div>
          <h2 class="mli-title">Level Instansi</h2>
          <p class="mli-muted">Katalog tier (Pusat, Regional, Cabang) untuk induk instansi.</p>
        </div>
        <div class="flex gap-2 align-items-center">
          <InputText
            v-model="keyword"
            placeholder="Cari nama atau keterangan…"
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
        <DataTable :value="rows" :loading="loading" data-key="instansi_level_id" striped-rows size="small">
          <Column field="instansi_level_nama" header="Level" />
          <Column field="instansi_level_keterangan" header="Keterangan" />
          <Column field="instansi_level_sort" header="Urutan" style="width: 7rem" />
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
        <span class="mli-muted">{{ rows.length }} level</span>
      </div>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-layers"
      :title="form.instansi_level_id ? 'Ubah level instansi' : 'Tambah level instansi'"
      size="md"
    >
      <div class="mli-field">
        <label for="mli-nama">Level</label>
        <InputText id="mli-nama" v-model="form.instansi_level_nama" class="w-full" />
      </div>
      <div class="mli-field">
        <label for="mli-ket">Keterangan</label>
        <InputText id="mli-ket" v-model="form.instansi_level_keterangan" class="w-full" />
      </div>
      <div class="mli-field">
        <label for="mli-sort">Urutan</label>
        <InputNumber
          id="mli-sort"
          v-model="form.instansi_level_sort"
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
