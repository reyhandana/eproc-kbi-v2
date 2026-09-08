<script setup>
/**
 * Profil evaluasi: daftar profil (Card/AppTable), komponen, set default, katalog baca.
 */
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import { profilBolehDitawarkanSebagaiDefault, unwrapList } from '../../_shared/eprocMdHelpers.ts';

// ============================================================
// PROPS / EMITS
// ============================================================
const props = defineProps({
  /** ID modul dispatcher (sama dengan layar induk). */
  moduleId: { type: String, required: true },
});

const emit = defineEmits(['changed']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + RBAC + umpan balik UI
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Tab aktif: profil | formula | ronde. */
const subView = ref('profil');
/** Error muat halaman. */
const pageError = ref('');
/** Baris profil. */
const rows = ref([]);
/** Total profil. */
const total = ref(0);
/** Loading daftar profil. */
const loading = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword terapan. */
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
/** Dialog profil terbuka. */
const showForm = ref(false);
/** Mode form profil. */
const formMode = ref('create');
/** Draft profil. */
const form = ref({});
/** Menyimpan profil. */
const saving = ref(false);
/** Dialog daftar komponen terbuka. */
const showKomponen = ref(false);
/** Profil terpilih untuk komponen. */
const komponenParent = ref(null);
/** Baris komponen. */
const komponenRows = ref([]);
/** Dialog form komponen. */
const showKomponenForm = ref(false);
/** Mode form komponen. */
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

/** RBAC tambah profil. */
const canInsert = computed(() => can('evaluasi_metode_insert'));
/** RBAC ubah profil. */
const canUpdate = computed(() => can('evaluasi_metode_update'));
/** RBAC hapus profil. */
const canDelete = computed(() => can('evaluasi_metode_delete'));
/** RBAC tambah komponen. */
const canKomponenInsert = computed(() => can('evaluasi_metode_komponen_insert'));
/** RBAC ubah komponen. */
const canKomponenUpdate = computed(() => can('evaluasi_metode_komponen_update'));
/** RBAC hapus komponen. */
const canKomponenDelete = computed(() => can('evaluasi_metode_komponen_delete'));
/** RBAC set default. */
const canSetDefault = computed(() => can('evaluasi_metode_set_default'));
/** Offset nomor baris profil. */
const rowNumberOffset = computed(() => first.value);

// ============================================================
// HANDLERS
// ============================================================
/** Severity tag status profil. */
function statusSeverity(status) {
  if (status === 'aktif') return 'success';
  if (status === 'nonaktif') return 'secondary';
  return 'warn';
}

/** Muat katalog formula & tipe ronde (baca). */
async function loadCatalogs() {
  const [fRes, rRes] = await Promise.all([
    module(props.moduleId, 'evaluasi_formula', 'list', { page: 1, limit: 200 }),
    module(props.moduleId, 'bidding_tipe_ronde', 'list', { page: 1, limit: 200 }),
  ]);
  formulaRows.value = unwrapList(fRes.result);
  formulaOptions.value = formulaRows.value;
  rondeRows.value = unwrapList(rRes.result);
}

/** Muat daftar profil. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(props.moduleId, 'evaluasi_metode', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Terapkan pencarian profil. */
function handleSearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadList();
}

/** Ganti halaman daftar profil. */
function onPage(event) {
  onPaginatorPage(event);
  void loadList();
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

/** Buka form tambah profil. */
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

/** Buka form ubah profil. */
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

/** Simpan create/update profil. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, 'evaluasi_metode', action, { ...form.value });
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

/** Konfirmasi dan hapus profil. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus profil evaluasi?', 'Profil yang masih dipakai sebagai default tidak dapat dihapus.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'evaluasi_metode', 'delete', { evaluasi_metode_id: row.evaluasi_metode_id });
    toast.success('Profil dihapus.');
    await loadList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog komponen untuk satu profil. */
async function openKomponen(row) {
  komponenParent.value = row;
  showKomponen.value = true;
  await loadKomponen();
}

/** Muat komponen profil terpilih. */
async function loadKomponen() {
  if (!komponenParent.value) return;
  try {
    const res = await module(props.moduleId, 'evaluasi_metode_komponen', 'list', {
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

/** Form komponen kosong dengan FK profil. */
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

/** Buka form tambah komponen. */
function openKomponenCreate() {
  komponenFormMode.value = 'create';
  komponenForm.value = emptyKomponen();
  showKomponenForm.value = true;
}

/** Buka form ubah komponen. */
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
    await module(props.moduleId, 'evaluasi_metode_komponen', action, { ...komponenForm.value });
    toast.success(komponenFormMode.value === 'edit' ? 'Komponen diperbarui.' : 'Komponen disimpan.');
    showKomponenForm.value = false;
    await loadKomponen();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    komponenSaving.value = false;
  }
}

/** Konfirmasi dan hapus komponen. */
async function handleKomponenDelete(row) {
  const ok = await confirmDelete('Hapus komponen?', 'Total bobot skor tersisa harus tetap 100 bila masih ada komponen skor.');
  if (!ok) return;
  try {
    await module(props.moduleId, 'evaluasi_metode_komponen', 'delete', {
      evaluasi_metode_komponen_id: row.evaluasi_metode_komponen_id,
    });
    toast.success('Komponen dihapus.');
    await loadKomponen();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog set default — picklist lokal modul ini. */
async function openDefault(row) {
  try {
    const [mRes, jRes] = await Promise.all([
      module(props.moduleId, 'picklist', 'metode', { page: 1, limit: 200 }),
      module(props.moduleId, 'picklist', 'jenis_pengadaan', { page: 1, limit: 200 }),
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

/** Terapkan profil default ke metode dan/atau jenis. */
async function saveDefault() {
  defaultSaving.value = true;
  try {
    await module(props.moduleId, 'evaluasi_metode', 'set_default', { ...defaultForm.value });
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
  <div class="emp-profil">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <Message class="emp-info" severity="info" :closable="false">
      Rumus pemenang tidak dihitung di sini. Katalog formula hanya dibaca; komponen berbobot disimpan sebagai data.
      Total bobot skor harus 100. Harga otomatis tidak memakai skor evaluator.
    </Message>

    <Tabs v-model:value="subView">
      <TabList>
        <Tab value="profil"><span class="emp-tab"><i class="pi pi-sliders-h" aria-hidden="true" /> Profil</span></Tab>
        <Tab value="formula"><span class="emp-tab"><i class="pi pi-book" aria-hidden="true" /> Katalog formula</span></Tab>
        <Tab value="ronde"><span class="emp-tab"><i class="pi pi-replay" aria-hidden="true" /> Tipe ronde</span></Tab>
      </TabList>
      <TabPanels>
        <TabPanel value="profil">
          <AppTable
            :items="rows"
            :loading="loading"
            data-key="evaluasi_metode_id"
            row-numbers
            :row-number-offset="rowNumberOffset"
            :fill-viewport="false"
          >
            <template #toolbar>
              <AppTableToolbar>
                <AppTableSearchBar :loading="loading" :show-filter="false" @search="handleSearch">
                  <template #search>
                    <IconField>
                      <InputIcon class="pi pi-search" />
                      <InputText
                        v-model="keyword"
                        size="small"
                        placeholder="Cari nama profil atau formula…"
                        style="min-width: 14rem; max-width: 22rem"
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
                      @click="loadList"
                    />
                    <Button v-if="canInsert" label="Tambah profil" icon="pi pi-plus" size="small" @click="openCreate" />
                  </template>
                </AppTableSearchBar>
              </AppTableToolbar>
            </template>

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
                <div class="emp-row-actions">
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
              <div class="emp-empty" role="status">
                <img :src="emptyTableImg" alt="" class="emp-empty-illust" width="220" height="140" />
                <h3 class="emp-empty-title">Belum ada profil</h3>
                <p>Susun profil evaluasi dari katalog formula, lalu atur komponen berbobot bila formula memerlukannya.</p>
              </div>
            </template>
            <template #footer>
              <AppPaginatorBar
                :first="first"
                :rows="limit"
                :total-records="total"
                :rows-per-page-options="rowsPerPageOptions"
                record-label="profil"
                @page="onPage"
              />
            </template>
          </AppTable>
        </TabPanel>

        <TabPanel value="formula">
          <AppTable :items="formulaRows" data-key="evaluasi_formula_id" :fill-viewport="false">
            <Column field="evaluasi_formula_kode" header="Kode" style="min-width: 10rem" />
            <Column field="evaluasi_formula_nama" header="Nama" style="min-width: 12rem" />
            <Column header="Butuh komponen" style="width: 8rem">
              <template #body="{ data }">
                <Tag
                  :value="data.evaluasi_formula_butuh_komponen ? 'Ya' : 'Tidak'"
                  :severity="data.evaluasi_formula_butuh_komponen ? 'info' : 'secondary'"
                />
              </template>
            </Column>
            <template #empty>
              <p class="emp-empty-inline">Katalog formula belum tersedia.</p>
            </template>
          </AppTable>
        </TabPanel>

        <TabPanel value="ronde">
          <AppTable :items="rondeRows" data-key="bidding_tipe_ronde_id" :fill-viewport="false">
            <Column field="bidding_tipe_ronde_kode" header="Kode" style="min-width: 8rem" />
            <Column field="bidding_tipe_ronde_nama" header="Nama" style="min-width: 10rem" />
            <template #empty>
              <p class="emp-empty-inline">Katalog tipe ronde belum tersedia.</p>
            </template>
          </AppTable>
        </TabPanel>
      </TabPanels>
    </Tabs>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      icon="pi pi-sliders-h"
      :title="formMode === 'edit' ? 'Ubah profil evaluasi' : 'Tambah profil evaluasi'"
      size="form"
      maximizable
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-em-nama">Nama profil <span class="emp-req">*</span></label>
            <InputText id="emp-em-nama" v-model="form.evaluasi_metode_nama" fluid />
          </div>
          <div class="emp-field">
            <label for="emp-em-formula">Formula <span class="emp-req">*</span></label>
            <Select
              id="emp-em-formula"
              v-model="form.evaluasi_formula_id"
              :options="formulaOptions"
              option-label="evaluasi_formula_nama"
              option-value="evaluasi_formula_id"
              placeholder="Pilih dari katalog"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-em-status">Status</label>
            <Select
              id="emp-em-status"
              v-model="form.evaluasi_metode_status"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-em-min">Ambang skor teknis</label>
            <InputNumber
              id="emp-em-min"
              v-model="form.evaluasi_metode_min_skor_teknis"
              fluid
              :min-fraction-digits="0"
              :max-fraction-digits="2"
            />
          </div>
          <div class="emp-field">
            <label for="emp-em-tkdn">Preferensi TKDN maksimal</label>
            <InputNumber
              id="emp-em-tkdn"
              v-model="form.evaluasi_metode_preferensi_tkdn_maksimal"
              fluid
              :min-fraction-digits="0"
              :max-fraction-digits="2"
            />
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
      <div class="fw-dialog-host emp-nested">
        <div class="flex justify-content-end">
          <Button
            v-if="canKomponenInsert"
            label="Tambah komponen"
            icon="pi pi-plus"
            size="small"
            @click="openKomponenCreate"
          />
        </div>
        <AppTable :items="komponenRows" data-key="evaluasi_metode_komponen_id" :fill-viewport="false">
          <Column field="evaluasi_metode_komponen_urutan" header="Urutan" style="width: 5rem" />
          <Column field="evaluasi_metode_komponen_nama" header="Nama" />
          <Column field="evaluasi_metode_komponen_tipe" header="Tipe" />
          <Column field="evaluasi_metode_komponen_sumber" header="Sumber" />
          <Column field="evaluasi_metode_komponen_bobot" header="Bobot" />
          <Column header="" style="width: 6.5rem" body-class="text-right">
            <template #body="{ data }">
              <div class="emp-row-actions">
                <Button
                  v-if="canKomponenUpdate"
                  icon="pi pi-pencil"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah"
                  @click="openKomponenEdit(data)"
                />
                <Button
                  v-if="canKomponenDelete"
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus"
                  @click="handleKomponenDelete(data)"
                />
              </div>
            </template>
          </Column>
          <template #empty>
            <p class="emp-empty-inline">Belum ada komponen. Formula tanpa komponen skor tidak wajib diisi.</p>
          </template>
        </AppTable>
      </div>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showKomponenForm"
      variant="primary"
      icon="pi pi-percentage"
      :title="komponenFormMode === 'edit' ? 'Ubah komponen' : 'Tambah komponen'"
      size="md"
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-kom-nama">Nama <span class="emp-req">*</span></label>
            <InputText id="emp-kom-nama" v-model="komponenForm.evaluasi_metode_komponen_nama" fluid />
          </div>
          <div class="emp-field">
            <label for="emp-kom-tipe">Tipe <span class="emp-req">*</span></label>
            <Select
              id="emp-kom-tipe"
              v-model="komponenForm.evaluasi_metode_komponen_tipe"
              :options="tipeOptions"
              option-label="label"
              option-value="value"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-kom-sumber">Sumber <span class="emp-req">*</span></label>
            <Select
              id="emp-kom-sumber"
              v-model="komponenForm.evaluasi_metode_komponen_sumber"
              :options="sumberOptions"
              option-label="label"
              option-value="value"
              fluid
            />
          </div>
          <div class="emp-field">
            <label for="emp-kom-bobot">Bobot (skor)</label>
            <InputNumber
              id="emp-kom-bobot"
              v-model="komponenForm.evaluasi_metode_komponen_bobot"
              fluid
              :min="0"
              :max="100"
              :min-fraction-digits="0"
              :max-fraction-digits="2"
            />
          </div>
          <div class="emp-field">
            <label for="emp-kom-urutan">Urutan <span class="emp-req">*</span></label>
            <InputNumber id="emp-kom-urutan" v-model="komponenForm.evaluasi_metode_komponen_urutan" fluid :min="0" />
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
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div class="emp-field emp-field--full">
            <label for="emp-def-metode">Metode</label>
            <Select
              id="emp-def-metode"
              v-model="defaultForm.metode_id"
              :options="metodeOptions"
              option-label="metode_nama"
              option-value="metode_id"
              placeholder="Opsional"
              show-clear
              fluid
            />
          </div>
          <div class="emp-field emp-field--full">
            <label for="emp-def-jenis">Jenis pengadaan</label>
            <Select
              id="emp-def-jenis"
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

<style scoped>
.emp-profil {
  color: var(--fw-text, var(--p-text-color, #0f172a));
}

.emp-info {
  margin-bottom: 0.75rem;
}

.emp-tab {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.emp-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.5rem;
  padding: 2rem 1rem;
  text-align: center;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.emp-empty-illust {
  opacity: 0.92;
}

.emp-empty-title {
  margin: 0;
  color: var(--fw-text, var(--p-text-color, #0f172a));
  font-size: 1rem;
}

.emp-empty-inline {
  margin: 0.75rem;
  color: var(--fw-text-muted, var(--p-text-muted-color, #64748b));
}

.emp-form-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
  gap: 0.85rem 1rem;
}

.emp-field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.emp-field--full {
  grid-column: 1 / -1;
}

.emp-field label {
  font-weight: 600;
  font-size: 0.8rem;
}

.emp-req {
  color: var(--p-red-500, #ef4444);
}

.emp-row-actions {
  display: inline-flex;
  gap: 0.25rem;
  justify-content: flex-end;
}

.emp-nested {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 16rem;
}
</style>
