<script setup>
/**
 * Pemetaan tahap ke metode: filter metode, urutan, wajib, tampil ke vendor.
 */
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppHighlightText from '@/components/ui/AppHighlightText.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import AppTableSearchBar from '@/components/ui/AppTableSearchBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';

const emit = defineEmits(['changed']);

/** ID modul layar ini. */
const MODULE_ID = 'master-data-pemetaan';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Filter metode aktif. */
const metodeId = ref(null);
/** Opsi metode. */
const metodeOptions = ref([]);
/** Opsi tahap katalog. */
const tahapOptions = ref([]);
/** Baris pemetaan. */
const rows = ref([]);
/** Total server. */
const total = ref(0);
/** Loading tabel. */
const loading = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword diterapkan. */
const appliedKeyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Mode create|edit. */
const formMode = ref('create');
/** Draft pemetaan. */
const form = ref({
  metode_tahap_id: null,
  metode_id: null,
  tahap_id: null,
  metode_tahap_urutan: 1,
  metode_tahap_wajib: true,
  metode_tahap_tampil_vendor: true,
});
/** Menyimpan. */
const saving = ref(false);

/** Boleh tambah pemetaan. */
const canInsert = computed(() => can('metode_tahap_insert'));
/** Boleh ubah. */
const canUpdate = computed(() => can('metode_tahap_update'));
/** Boleh hapus. */
const canDelete = computed(() => can('metode_tahap_delete'));

/** Muat picklist metode & tahap dari handler modul ini. */
async function loadPicklists() {
  const [metodeRes, tahapRes] = await Promise.all([
    module(MODULE_ID, 'picklist', 'metode', { page: 1, limit: 200 }),
    module(MODULE_ID, 'picklist', 'tahap', { page: 1, limit: 200 }),
  ]);
  metodeOptions.value = unwrapList(metodeRes.result);
  tahapOptions.value = unwrapList(tahapRes.result);
}

/** Muat pemetaan. */
async function loadList() {
  loading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'metode_tahap', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
      metode_id: metodeId.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Terapkan pencarian. */
function handleSearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  loadList();
}

/** Ganti halaman. */
function onPage(event) {
  onPaginatorPage(event);
  loadList();
}

/** Filter metode berubah. */
function onMetodeFilter() {
  first.value = 0;
  loadList();
}

/** Buka tambah. */
async function openCreate() {
  try {
    await loadPicklists();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'create';
  form.value = {
    metode_tahap_id: null,
    metode_id: metodeId.value,
    tahap_id: null,
    metode_tahap_urutan: rows.value.length + 1,
    metode_tahap_wajib: true,
    metode_tahap_tampil_vendor: true,
  };
  showForm.value = true;
}

/** Buka ubah. */
async function openEdit(row) {
  try {
    await loadPicklists();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'edit';
  form.value = { ...row };
  showForm.value = true;
}

/** Simpan pemetaan. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(MODULE_ID, 'metode_tahap', action, { ...form.value });
    toast.success(formMode.value === 'edit' ? 'Pemetaan diperbarui.' : 'Pemetaan disimpan.');
    showForm.value = false;
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus pemetaan. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus pemetaan?', 'Tahap ini tidak lagi mengikuti metode tersebut.');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'metode_tahap', 'delete', { metode_tahap_id: row.metode_tahap_id });
    toast.success('Pemetaan dihapus.');
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

onMounted(async () => {
  try {
    await loadPicklists();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
  await loadList();
});

defineExpose({ reload: loadList });
</script>

<template>
  <div class="emd-pane">
    <div class="emd-toolbar">
      <AppTableSearchBar :loading="loading" :show-filter="false" @search="handleSearch">
        <template #leading>
          <Select
            v-model="metodeId"
            :options="metodeOptions"
            option-label="metode_nama"
            option-value="metode_id"
            placeholder="Semua metode"
            show-clear
            size="small"
            style="min-width: 14rem"
            @update:model-value="onMetodeFilter"
          />
        </template>
        <template #search>
          <InputText
            v-model="keyword"
            placeholder="Cari tahap atau metode…"
            size="small"
            style="min-width: 12rem; max-width: 20rem"
            @keyup.enter="handleSearch"
          />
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
          <Button
            v-if="canInsert"
            label="Tambah pemetaan"
            icon="pi pi-plus"
            size="small"
            @click="openCreate"
          />
        </template>
      </AppTableSearchBar>
    </div>

    <div class="emd-table-wrap">
      <DataTable
        :value="rows"
        :loading="loading"
        data-key="metode_tahap_id"
        scrollable
        scroll-height="flex"
        striped-rows
        class="emd-table p-datatable-sm"
      >
        <Column header="No." style="width: 3rem" body-class="text-center">
          <template #body="{ index }">{{ first + index + 1 }}</template>
        </Column>
        <Column header="Metode" style="min-width: 9rem">
          <template #body="{ data }">
            <AppHighlightText :text="data.metode_nama" :keyword="appliedKeyword" />
          </template>
        </Column>
        <Column header="Tahap" style="min-width: 10rem">
          <template #body="{ data }">
            <div>
              <AppHighlightText class="font-semibold" :text="data.tahap_nama" :keyword="appliedKeyword" />
              <div class="text-color-secondary text-sm">{{ data.tahap_kode }}</div>
            </div>
          </template>
        </Column>
        <Column field="metode_tahap_urutan" header="Urutan" style="width: 5.5rem" />
        <Column header="Wajib" style="width: 5.5rem">
          <template #body="{ data }">
            <Tag :value="data.metode_tahap_wajib ? 'Ya' : 'Tidak'" :severity="data.metode_tahap_wajib ? 'success' : 'secondary'" />
          </template>
        </Column>
        <Column header="Tampil vendor" style="width: 7rem">
          <template #body="{ data }">
            <Tag
              :value="data.metode_tahap_tampil_vendor ? 'Ya' : 'Tidak'"
              :severity="data.metode_tahap_tampil_vendor ? 'info' : 'secondary'"
            />
          </template>
        </Column>
        <Column header="" style="width: 6.5rem" body-class="text-right">
          <template #body="{ data }">
            <div class="emd-row-actions">
              <Button
                v-if="canUpdate"
                icon="pi pi-pencil"
                text
                rounded
                size="small"
                aria-label="Ubah"
                @click="openEdit(data)"
              />
              <Button
                v-if="canDelete"
                icon="pi pi-trash"
                text
                rounded
                size="small"
                severity="danger"
                aria-label="Hapus"
                @click="handleDelete(data)"
              />
            </div>
          </template>
        </Column>
        <template #empty>
          <div class="emd-empty" role="status">
            <img :src="emptyTableImg" alt="" class="emd-empty-illust" width="220" height="140" />
            <h3 class="emd-empty-title">Belum ada pemetaan</h3>
            <p>Hubungkan tahap ke metode tanpa mengunci kombinasi di sistem. Urutan dan kewajiban diatur di sini.</p>
          </div>
        </template>
      </DataTable>
    </div>

    <footer class="emd-shell-footer">
      <AppPaginatorBar
        :first="first"
        :rows="limit"
        :total-records="total"
        :rows-per-page-options="rowsPerPageOptions"
        record-label="pemetaan"
        @page="onPage"
      />
    </footer>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="formMode === 'edit' ? 'Ubah pemetaan' : 'Tambah pemetaan'"
      size="form"
    >
      <div class="module-master-data fw-dialog-host">
        <div class="emd-form-grid">
          <div class="emd-field">
            <label for="emd-mt-metode">Metode <span class="emd-req">*</span></label>
            <Select
              id="emd-mt-metode"
              v-model="form.metode_id"
              :options="metodeOptions"
              option-label="metode_nama"
              option-value="metode_id"
              placeholder="Pilih metode"
              fluid
            />
          </div>
          <div class="emd-field">
            <label for="emd-mt-tahap">Tahap <span class="emd-req">*</span></label>
            <Select
              id="emd-mt-tahap"
              v-model="form.tahap_id"
              :options="tahapOptions"
              option-label="tahap_nama"
              option-value="tahap_id"
              placeholder="Pilih tahap"
              fluid
            />
          </div>
          <div class="emd-field">
            <label for="emd-mt-urutan">Urutan <span class="emd-req">*</span></label>
            <InputNumber id="emd-mt-urutan" v-model="form.metode_tahap_urutan" fluid :min="0" />
          </div>
          <div class="emd-field">
            <label class="flex align-items-center gap-2">
              <Checkbox v-model="form.metode_tahap_wajib" binary />
              Wajib dilalui
            </label>
          </div>
          <div class="emd-field">
            <label class="flex align-items-center gap-2">
              <Checkbox v-model="form.metode_tahap_tampil_vendor" binary />
              Tampil ke vendor
            </label>
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
