<script setup>
/**
 * Profil evaluasi: katalog formula (baca), profil, komponen berbobot, default metode/jenis, tipe ronde.
 */
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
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
import { profilBolehDitawarkanSebagaiDefault, unwrapList } from '../../_shared/eprocMdHelpers.ts';

const emit = defineEmits(['changed']);

/** ID modul layar ini. */
const MODULE_ID = 'master-data-profil-evaluasi';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Sub-tampilan: profil | formula | ronde. */
const subView = ref('profil');
/** Baris profil. */
const rows = ref([]);
/** Total profil. */
const total = ref(0);
/** Loading. */
const loading = ref(false);
/** Keyword. */
const keyword = ref('');
/** Keyword diterapkan. */
const appliedKeyword = ref('');
/** Katalog formula (baca). */
const formulaRows = ref([]);
/** Tipe ronde (baca). */
const rondeRows = ref([]);
/** Opsi formula untuk form. */
const formulaOptions = ref([]);
/** Opsi metode untuk set default. */
const metodeOptions = ref([]);
/** Opsi jenis untuk set default. */
const jenisOptions = ref([]);
/** Dialog profil. */
const showForm = ref(false);
/** Mode profil. */
const formMode = ref('create');
/** Draft profil. */
const form = ref({});
/** Menyimpan profil. */
const saving = ref(false);
/** Dialog komponen. */
const showKomponen = ref(false);
/** Profil terpilih untuk komponen. */
const komponenParent = ref(null);
/** Baris komponen. */
const komponenRows = ref([]);
/** Dialog form komponen. */
const showKomponenForm = ref(false);
/** Mode komponen. */
const komponenFormMode = ref('create');
/** Draft komponen. */
const komponenForm = ref({});
/** Menyimpan komponen. */
const komponenSaving = ref(false);
/** Dialog set default. */
const showDefault = ref(false);
/** Draft set default. */
const defaultForm = ref({ evaluasi_metode_id: null, metode_id: null, jenis_pengadaan_id: null });
/** Menyimpan default. */
const defaultSaving = ref(false);

/** Status profil. */
const statusOptions = [
  { label: 'Draft', value: 'draft' },
  { label: 'Aktif', value: 'aktif' },
  { label: 'Nonaktif', value: 'nonaktif' },
];
/** Tipe komponen. */
const tipeOptions = [
  { label: 'Skor', value: 'skor' },
  { label: 'Lulus / tidak lulus', value: 'pass_fail' },
];
/** Sumber komponen — nilai dari katalog, bukan rumus UI. */
const sumberOptions = [
  { label: 'Isian evaluator', value: 'manual' },
  { label: 'Harga otomatis', value: 'harga_otomatis' },
];

/** RBAC profil. */
const canInsert = computed(() => can('evaluasi_metode_insert'));
/** RBAC ubah profil. */
const canUpdate = computed(() => can('evaluasi_metode_update'));
/** RBAC hapus profil. */
const canDelete = computed(() => can('evaluasi_metode_delete'));
/** RBAC komponen. */
const canKomponenInsert = computed(() => can('evaluasi_metode_komponen_insert'));
/** RBAC ubah komponen. */
const canKomponenUpdate = computed(() => can('evaluasi_metode_komponen_update'));
/** RBAC hapus komponen. */
const canKomponenDelete = computed(() => can('evaluasi_metode_komponen_delete'));
/** RBAC set default. */
const canSetDefault = computed(() => can('evaluasi_metode_set_default'));

/** Severity tag status. */
function statusSeverity(status) {
  if (status === 'aktif') return 'success';
  if (status === 'nonaktif') return 'secondary';
  return 'warn';
}

/** Muat katalog formula & ronde (baca). */
async function loadCatalogs() {
  const [fRes, rRes] = await Promise.all([
    module(MODULE_ID, 'evaluasi_formula', 'list', { page: 1, limit: 200 }),
    module(MODULE_ID, 'bidding_tipe_ronde', 'list', { page: 1, limit: 200 }),
  ]);
  formulaRows.value = unwrapList(fRes.result);
  formulaOptions.value = formulaRows.value;
  rondeRows.value = unwrapList(rRes.result);
}

/** Muat profil. */
async function loadList() {
  loading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'evaluasi_metode', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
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

/** Cari profil. */
function handleSearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  loadList();
}

/** Paginator. */
function onPage(event) {
  onPaginatorPage(event);
  loadList();
}

/** Form profil kosong. */
function emptyProfil() {
  return {
    evaluasi_metode_id: null,
    evaluasi_formula_id: null,
    evaluasi_metode_nama: '',
    evaluasi_metode_min_skor_teknis: null,
    evaluasi_metode_preferensi_tkdn_maksimal: null,
    evaluasi_metode_status: 'draft',
  };
}

/** Buka tambah profil. */
async function openCreate() {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'create';
  form.value = emptyProfil();
  showForm.value = true;
}

/** Buka ubah profil. */
async function openEdit(row) {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  formMode.value = 'edit';
  form.value = { ...emptyProfil(), ...row };
  showForm.value = true;
}

/** Simpan profil. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(MODULE_ID, 'evaluasi_metode', action, { ...form.value });
    toast.success(formMode.value === 'edit' ? 'Profil diperbarui.' : 'Profil disimpan.');
    showForm.value = false;
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus profil. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus profil evaluasi?', 'Profil yang masih dipakai sebagai default tidak dapat dihapus.');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'evaluasi_metode', 'delete', { evaluasi_metode_id: row.evaluasi_metode_id });
    toast.success('Profil dihapus.');
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka komponen profil. */
async function openKomponen(row) {
  komponenParent.value = row;
  showKomponen.value = true;
  await loadKomponen();
}

/** Muat komponen. */
async function loadKomponen() {
  if (!komponenParent.value) return;
  try {
    const res = await module(MODULE_ID, 'evaluasi_metode_komponen', 'list', {
      page: 1,
      limit: 200,
      evaluasi_metode_id: komponenParent.value.evaluasi_metode_id,
    });
    komponenRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    komponenRows.value = [];
  }
}

/** Form komponen kosong. */
function emptyKomponen() {
  return {
    evaluasi_metode_komponen_id: null,
    evaluasi_metode_id: komponenParent.value?.evaluasi_metode_id,
    evaluasi_metode_komponen_nama: '',
    evaluasi_metode_komponen_tipe: 'skor',
    evaluasi_metode_komponen_sumber: 'manual',
    evaluasi_metode_komponen_bobot: null,
    evaluasi_metode_komponen_urutan: komponenRows.value.length + 1,
  };
}

/** Buka tambah komponen. */
function openKomponenCreate() {
  komponenFormMode.value = 'create';
  komponenForm.value = emptyKomponen();
  showKomponenForm.value = true;
}

/** Buka ubah komponen. */
function openKomponenEdit(row) {
  komponenFormMode.value = 'edit';
  komponenForm.value = { ...emptyKomponen(), ...row };
  showKomponenForm.value = true;
}

/** Simpan komponen — validasi bobot di server. */
async function saveKomponen() {
  komponenSaving.value = true;
  try {
    const action = komponenFormMode.value === 'edit' ? 'update' : 'insert';
    await module(MODULE_ID, 'evaluasi_metode_komponen', action, { ...komponenForm.value });
    toast.success(komponenFormMode.value === 'edit' ? 'Komponen diperbarui.' : 'Komponen disimpan.');
    showKomponenForm.value = false;
    await loadKomponen();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    komponenSaving.value = false;
  }
}

/** Hapus komponen. */
async function handleKomponenDelete(row) {
  const ok = await confirmDelete('Hapus komponen?', 'Total bobot skor tersisa harus tetap 100 bila masih ada komponen skor.');
  if (!ok) return;
  try {
    await module(MODULE_ID, 'evaluasi_metode_komponen', 'delete', {
      evaluasi_metode_komponen_id: row.evaluasi_metode_komponen_id,
    });
    toast.success('Komponen dihapus.');
    await loadKomponen();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka set default — picklist lokal modul ini. */
async function openDefault(row) {
  try {
    const [mRes, jRes] = await Promise.all([
      module(MODULE_ID, 'picklist', 'metode', { page: 1, limit: 200 }),
      module(MODULE_ID, 'picklist', 'jenis_pengadaan', { page: 1, limit: 200 }),
    ]);
    metodeOptions.value = unwrapList(mRes.result);
    jenisOptions.value = unwrapList(jRes.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  defaultForm.value = {
    evaluasi_metode_id: row.evaluasi_metode_id,
    metode_id: null,
    jenis_pengadaan_id: null,
  };
  showDefault.value = true;
}

/** Simpan default profil ke md_metode / md_jenis_pengadaan. */
async function saveDefault() {
  defaultSaving.value = true;
  try {
    await module(MODULE_ID, 'evaluasi_metode', 'set_default', { ...defaultForm.value });
    toast.success('Profil default ditetapkan.');
    showDefault.value = false;
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    defaultSaving.value = false;
  }
}

onMounted(async () => {
  try {
    await loadCatalogs();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
  await loadList();
});

defineExpose({ reload: loadList });
</script>

<template>
  <div class="emd-pane">
    <Message class="emd-info" severity="info" :closable="false">
      Rumus pemenang tidak dihitung di sini. Katalog formula hanya dibaca; komponen berbobot disimpan sebagai data.
      Total bobot skor harus 100. Harga otomatis tidak memakai skor evaluator.
    </Message>

    <div class="emd-toolbar flex flex-wrap gap-2 align-items-center">
      <Button
        label="Profil"
        size="small"
        :outlined="subView !== 'profil'"
        icon="pi pi-sliders-h"
        @click="subView = 'profil'"
      />
      <Button
        label="Katalog formula"
        size="small"
        :outlined="subView !== 'formula'"
        icon="pi pi-book"
        @click="subView = 'formula'"
      />
      <Button
        label="Tipe ronde"
        size="small"
        :outlined="subView !== 'ronde'"
        icon="pi pi-replay"
        @click="subView = 'ronde'"
      />
    </div>

    <template v-if="subView === 'profil'">
      <div class="emd-toolbar">
        <AppTableSearchBar :loading="loading" :show-filter="false" @search="handleSearch">
          <template #search>
            <InputText
              v-model="keyword"
              placeholder="Cari nama profil atau formula…"
              size="small"
              style="min-width: 14rem; max-width: 22rem"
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
            <Button v-if="canInsert" label="Tambah profil" icon="pi pi-plus" size="small" @click="openCreate" />
          </template>
        </AppTableSearchBar>
      </div>
      <div class="emd-table-wrap">
        <DataTable
          :value="rows"
          :loading="loading"
          data-key="evaluasi_metode_id"
          scrollable
          scroll-height="flex"
          striped-rows
          class="emd-table p-datatable-sm"
        >
          <Column header="No." style="width: 3rem" body-class="text-center">
            <template #body="{ index }">{{ first + index + 1 }}</template>
          </Column>
          <Column header="Profil" style="min-width: 10rem">
            <template #body="{ data }">
              <AppHighlightText :text="data.evaluasi_metode_nama" :keyword="appliedKeyword" />
            </template>
          </Column>
          <Column header="Formula" style="min-width: 9rem">
            <template #body="{ data }">
              <AppHighlightText :text="data.evaluasi_formula_nama" :keyword="appliedKeyword" />
            </template>
          </Column>
          <Column header="Status" style="width: 7rem">
            <template #body="{ data }">
              <Tag :value="data.evaluasi_metode_status" :severity="statusSeverity(data.evaluasi_metode_status)" />
            </template>
          </Column>
          <Column header="" style="width: 10rem" body-class="text-right">
            <template #body="{ data }">
              <div class="emd-row-actions">
                <Button
                  icon="pi pi-percentage"
                  text
                  rounded
                  size="small"
                  aria-label="Komponen"
                  @click="openKomponen(data)"
                />
                <Button
                  v-if="canSetDefault && profilBolehDitawarkanSebagaiDefault(data.evaluasi_metode_status)"
                  icon="pi pi-bookmark"
                  text
                  rounded
                  size="small"
                  aria-label="Jadikan default"
                  @click="openDefault(data)"
                />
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
              <h3 class="emd-empty-title">Belum ada profil</h3>
              <p>Susun profil evaluasi dari katalog formula, lalu atur komponen berbobot bila formula memerlukannya.</p>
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
          record-label="profil"
          @page="onPage"
        />
      </footer>
    </template>

    <div v-else-if="subView === 'formula'" class="emd-table-wrap">
      <DataTable :value="formulaRows" data-key="evaluasi_formula_id" class="emd-table p-datatable-sm" scrollable scroll-height="flex">
        <Column field="evaluasi_formula_kode" header="Kode" style="min-width: 10rem" />
        <Column field="evaluasi_formula_nama" header="Nama" style="min-width: 12rem" />
        <Column header="Butuh komponen" style="width: 8rem">
          <template #body="{ data }">
            <Tag :value="data.evaluasi_formula_butuh_komponen ? 'Ya' : 'Tidak'" :severity="data.evaluasi_formula_butuh_komponen ? 'info' : 'secondary'" />
          </template>
        </Column>
        <template #empty>
          <p class="m-3 text-color-secondary">Katalog formula belum tersedia.</p>
        </template>
      </DataTable>
    </div>

    <div v-else class="emd-table-wrap">
      <DataTable :value="rondeRows" data-key="bidding_tipe_ronde_id" class="emd-table p-datatable-sm" scrollable scroll-height="flex">
        <Column field="bidding_tipe_ronde_kode" header="Kode" style="min-width: 8rem" />
        <Column field="bidding_tipe_ronde_nama" header="Nama" style="min-width: 10rem" />
        <template #empty>
          <p class="m-3 text-color-secondary">Katalog tipe ronde belum tersedia.</p>
        </template>
      </DataTable>
    </div>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-sliders-h"
      :title="formMode === 'edit' ? 'Ubah profil evaluasi' : 'Tambah profil evaluasi'"
      size="form"
      maximizable
    >
      <div class="module-master-data fw-dialog-host">
        <div class="emd-form-grid">
          <div class="emd-field emd-field--full">
            <label for="emd-em-nama">Nama profil <span class="emd-req">*</span></label>
            <InputText id="emd-em-nama" v-model="form.evaluasi_metode_nama" fluid />
          </div>
          <div class="emd-field">
            <label for="emd-em-formula">Formula <span class="emd-req">*</span></label>
            <Select
              id="emd-em-formula"
              v-model="form.evaluasi_formula_id"
              :options="formulaOptions"
              option-label="evaluasi_formula_nama"
              option-value="evaluasi_formula_id"
              placeholder="Pilih dari katalog"
              fluid
            />
          </div>
          <div class="emd-field">
            <label for="emd-em-status">Status</label>
            <Select id="emd-em-status" v-model="form.evaluasi_metode_status" :options="statusOptions" option-label="label" option-value="value" fluid />
          </div>
          <div class="emd-field">
            <label for="emd-em-min">Ambang skor teknis</label>
            <InputNumber id="emd-em-min" v-model="form.evaluasi_metode_min_skor_teknis" fluid :min-fraction-digits="0" :max-fraction-digits="2" />
          </div>
          <div class="emd-field">
            <label for="emd-em-tkdn">Preferensi TKDN maksimal</label>
            <InputNumber id="emd-em-tkdn" v-model="form.evaluasi_metode_preferensi_tkdn_maksimal" fluid :min-fraction-digits="0" :max-fraction-digits="2" />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showKomponen"
      variant="info"
      icon="pi pi-percentage"
      title="Komponen profil"
      :subtitle="komponenParent?.evaluasi_metode_nama"
      size="form"
      maximizable
    >
      <div class="module-master-data fw-dialog-host emd-nested">
        <div class="flex justify-content-end">
          <Button v-if="canKomponenInsert" label="Tambah komponen" icon="pi pi-plus" size="small" @click="openKomponenCreate" />
        </div>
        <DataTable :value="komponenRows" data-key="evaluasi_metode_komponen_id" class="p-datatable-sm">
          <Column field="evaluasi_metode_komponen_urutan" header="Urutan" style="width: 5rem" />
          <Column field="evaluasi_metode_komponen_nama" header="Nama" />
          <Column field="evaluasi_metode_komponen_tipe" header="Tipe" />
          <Column field="evaluasi_metode_komponen_sumber" header="Sumber" />
          <Column field="evaluasi_metode_komponen_bobot" header="Bobot" />
          <Column header="" style="width: 6.5rem" body-class="text-right">
            <template #body="{ data }">
              <div class="emd-row-actions">
                <Button v-if="canKomponenUpdate" icon="pi pi-pencil" text rounded size="small" aria-label="Ubah" @click="openKomponenEdit(data)" />
                <Button v-if="canKomponenDelete" icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Hapus" @click="handleKomponenDelete(data)" />
              </div>
            </template>
          </Column>
          <template #empty>
            <p class="m-3 text-color-secondary">Belum ada komponen. Formula tanpa komponen skor tidak wajib diisi.</p>
          </template>
        </DataTable>
      </div>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showKomponenForm"
      variant="primary"
      icon="pi pi-percentage"
      :title="komponenFormMode === 'edit' ? 'Ubah komponen' : 'Tambah komponen'"
      size="md"
    >
      <div class="module-master-data fw-dialog-host">
        <div class="emd-form-grid">
          <div class="emd-field emd-field--full">
            <label for="emd-kom-nama">Nama <span class="emd-req">*</span></label>
            <InputText id="emd-kom-nama" v-model="komponenForm.evaluasi_metode_komponen_nama" fluid />
          </div>
          <div class="emd-field">
            <label for="emd-kom-tipe">Tipe <span class="emd-req">*</span></label>
            <Select id="emd-kom-tipe" v-model="komponenForm.evaluasi_metode_komponen_tipe" :options="tipeOptions" option-label="label" option-value="value" fluid />
          </div>
          <div class="emd-field">
            <label for="emd-kom-sumber">Sumber <span class="emd-req">*</span></label>
            <Select id="emd-kom-sumber" v-model="komponenForm.evaluasi_metode_komponen_sumber" :options="sumberOptions" option-label="label" option-value="value" fluid />
          </div>
          <div class="emd-field">
            <label for="emd-kom-bobot">Bobot (skor)</label>
            <InputNumber id="emd-kom-bobot" v-model="komponenForm.evaluasi_metode_komponen_bobot" fluid :min="0" :max="100" :min-fraction-digits="0" :max-fraction-digits="2" />
          </div>
          <div class="emd-field">
            <label for="emd-kom-urutan">Urutan <span class="emd-req">*</span></label>
            <InputNumber id="emd-kom-urutan" v-model="komponenForm.evaluasi_metode_komponen_urutan" fluid :min="0" />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showKomponenForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="komponenSaving" @click="saveKomponen" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showDefault"
      variant="primary"
      icon="pi pi-bookmark"
      title="Tetapkan profil default"
      subtitle="Pilih metode dan/atau jenis pengadaan."
      size="md"
    >
      <div class="module-master-data fw-dialog-host">
        <div class="emd-form-grid">
          <div class="emd-field emd-field--full">
            <label for="emd-def-metode">Metode</label>
            <Select
              id="emd-def-metode"
              v-model="defaultForm.metode_id"
              :options="metodeOptions"
              option-label="metode_nama"
              option-value="metode_id"
              placeholder="Opsional"
              show-clear
              fluid
            />
          </div>
          <div class="emd-field emd-field--full">
            <label for="emd-def-jenis">Jenis pengadaan</label>
            <Select
              id="emd-def-jenis"
              v-model="defaultForm.jenis_pengadaan_id"
              :options="jenisOptions"
              option-label="jenis_pengadaan_nama"
              option-value="jenis_pengadaan_id"
              placeholder="Opsional"
              show-clear
              fluid
            />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showDefault = false" />
        <Button label="Terapkan" icon="pi pi-check" size="small" :loading="defaultSaving" @click="saveDefault" />
      </template>
    </AppModalDialog>
  </div>
</template>
