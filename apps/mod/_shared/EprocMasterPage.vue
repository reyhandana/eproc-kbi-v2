<script setup>
/**
 * Shell UI master data eProcurement: Card + AppTable + dialog CRUD (pola sipuka, perilaku CatalogPane).
 */
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Card from 'primevue/card';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import EprocMasterChildPane from './EprocMasterChildPane.vue';
import { profilBolehDitawarkanSebagaiDefault, unwrapList } from './eprocMdHelpers.ts';

const props = defineProps({
  moduleId: { type: String, required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
  icon: { type: String, default: 'ti ti-database' },
  option: { type: String, required: true },
  pk: { type: String, required: true },
  columns: { type: Array, required: true },
  fields: { type: Array, required: true },
  searchPlaceholder: { type: String, default: 'Cari…' },
  addLabel: { type: String, default: 'Tambah' },
  recordLabel: { type: String, default: 'data' },
  child: { type: Object, default: null },
});

const emit = defineEmits(['changed']);

const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Baris halaman ini. */
const rows = ref([]);
/** Total server-side. */
const total = ref(0);
/** Loading tabel utama. */
const loading = ref(false);
/** Error muat halaman (ditampilkan AppPageAlert). */
const pageError = ref('');
/** Keyword input toolbar. */
const keyword = ref('');
/** Keyword terapan (API + highlight). */
const appliedKeyword = ref('');
/** Dialog form utama terbuka. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Draft form utama. */
const form = ref({});
/** Menyimpan form utama. */
const saving = ref(false);
/** Opsi select yang di-load dari API modul ini. */
const selectOptions = ref({});
/** Dialog anak terbuka. */
const showChild = ref(false);
/** Baris induk untuk CRUD anak. */
const childParent = ref(null);

/** Boleh tambah baris. */
const canInsert = computed(() => can(`${props.option}_insert`));
/** Boleh ubah baris. */
const canUpdate = computed(() => can(`${props.option}_update`));
/** Boleh hapus baris. */
const canDelete = computed(() => can(`${props.option}_delete`));
/** Offset nomor baris untuk paginator. */
const rowNumberOffset = computed(() => first.value);

/** Nilai default satu field form. */
function defaultFieldValue(field) {
  if (field.type === 'toggle') return Boolean(field.default ?? false);
  if (field.type === 'number') return field.default ?? null;
  if (field.type === 'multiselect') return field.default ?? [];
  return field.default ?? (field.type === 'select' ? null : '');
}

/** Objek form kosong dari definisi fields. */
function emptyForm() {
  const o = {};
  for (const field of props.fields) {
    o[field.key] = defaultFieldValue(field);
  }
  return o;
}

/** Muat opsi Select via action di modul yang sama. */
async function loadSelectOptions() {
  const next = {};
  for (const field of props.fields) {
    if ((field.type !== 'select' && field.type !== 'multiselect') || !field.loadOption) continue;
    const res = await module(props.moduleId, field.loadOption, field.loadAction || 'list', {
      page: 1,
      limit: 200,
    });
    let opts = unwrapList(res.result);
    if (field.forDefaultProfil) {
      const current = form.value[field.key];
      const valueKey = field.optionValue || 'value';
      opts = opts.filter(
        (r) =>
          profilBolehDitawarkanSebagaiDefault(String(r.evaluasi_metode_status ?? '')) ||
          r[valueKey] === current,
      );
    }
    next[field.key] = opts;
  }
  selectOptions.value = next;
}

/** Muat daftar utama dengan paginasi server. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(props.moduleId, props.option, 'list', {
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

/** Terapkan keyword pencarian dan muat ulang. */
function handleSearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadList();
}

/** Ganti halaman paginator. */
function onPage(event) {
  onPaginatorPage(event);
  void loadList();
}

/** Buka form tambah. */
async function openCreate() {
  formMode.value = 'create';
  form.value = emptyForm();
  try {
    await loadSelectOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  showForm.value = true;
}

/** Buka form ubah baris. */
async function openEdit(row) {
  formMode.value = 'edit';
  form.value = { ...emptyForm(), ...row };
  try {
    await loadSelectOptions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return;
  }
  showForm.value = true;
}

/** Simpan create/update baris utama. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(props.moduleId, props.option, action, { ...form.value });
    toast.success(formMode.value === 'edit' ? 'Data diperbarui.' : 'Data disimpan.');
    showForm.value = false;
    emit('changed');
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Konfirmasi dan hapus baris utama. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus data?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    await module(props.moduleId, props.option, 'delete', { [props.pk]: row[props.pk] });
    toast.success('Data dihapus.');
    emit('changed');
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Teks sel tabel (boolean → Ya/Tidak). */
function cellText(row, col) {
  const v = row[col.field];
  if (col.boolean) return v ? 'Ya' : 'Tidak';
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

/** Buka dialog CRUD anak untuk baris induk. */
function openChild(row) {
  childParent.value = row;
  showChild.value = true;
}

/** Notifikasi perubahan dari pane anak. */
function onChildChanged() {
  emit('changed');
}

onMounted(() => {
  void loadList();
});

defineExpose({ reload: loadList });
</script>

<template>
  <div class="eproc-master-page" style="font-size: var(--fw-font-size-md)">
    <Card>
      <template #title>
        <div class="emp-card-head flex flex-wrap align-items-center justify-content-between gap-2 w-full">
          <span class="inline-flex align-items-center gap-2">
            <i :class="icon" aria-hidden="true" />
            {{ title }}
          </span>
          <Button
            v-if="canInsert"
            :label="addLabel"
            icon="pi pi-plus"
            size="small"
            @click="openCreate"
          />
        </div>
      </template>
      <template v-if="description" #subtitle>{{ description }}</template>
      <template #content>
        <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

        <AppTable
          :items="rows"
          :loading="loading"
          :data-key="pk"
          row-numbers
          :row-number-offset="rowNumberOffset"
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
                      :placeholder="searchPlaceholder"
                      style="min-width: 12rem; max-width: 22rem"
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
                </template>
              </AppTableSearchBar>
            </AppTableToolbar>
          </template>

          <Column
            v-for="col in columns"
            :key="col.field"
            :field="col.field"
            :header="col.header"
            :style="col.style || 'min-width: 8rem'"
          >
            <template #body="{ data }">
              <Tag
                v-if="col.boolean"
                :value="cellText(data, col)"
                :severity="data[col.field] ? 'success' : 'secondary'"
              />
              <AppHighlightText
                v-else-if="col.highlight"
                :text="cellText(data, col)"
                :keyword="appliedKeyword"
              />
              <span v-else>{{ cellText(data, col) }}</span>
            </template>
          </Column>
          <Column header="" style="width: 8.5rem" body-class="text-right">
            <template #body="{ data }">
              <div class="emp-row-actions">
                <Button
                  v-if="child"
                  icon="pi pi-list"
                  text
                  rounded
                  size="small"
                  :aria-label="child.title"
                  @click="openChild(data)"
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
              <h3 class="emp-empty-title">Belum ada data</h3>
              <p>{{ title }} masih kosong. Tambahkan entri baru bila Anda berhak mengubah katalog ini.</p>
            </div>
          </template>
          <template #footer>
            <AppPaginatorBar
              :first="first"
              :rows="limit"
              :total-records="total"
              :rows-per-page-options="rowsPerPageOptions"
              :record-label="recordLabel"
              @page="onPage"
            />
          </template>
        </AppTable>
      </template>
    </Card>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="formMode === 'edit' ? `Ubah ${title}` : `Tambah ${title}`"
      size="form"
      maximizable
    >
      <div class="fw-dialog-host">
        <div class="emp-form-grid">
          <div
            v-for="field in fields"
            :key="field.key"
            class="emp-field"
            :class="{ 'emp-field--full': field.full }"
          >
            <label :for="`emp-${option}-${field.key}`">
              {{ field.label }}
              <span v-if="field.required" class="emp-req">*</span>
            </label>
            <InputText
              v-if="field.type === 'text' || field.type === 'string' || !field.type"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              fluid
            />
            <Textarea
              v-else-if="field.type === 'textarea'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              rows="3"
              fluid
            />
            <InputNumber
              v-else-if="field.type === 'number'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              fluid
              :min="field.min"
              :max="field.max"
              :min-fraction-digits="field.fraction || 0"
              :max-fraction-digits="field.fraction || 0"
            />
            <Select
              v-else-if="field.type === 'select'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              :options="field.options || selectOptions[field.key] || []"
              :option-label="field.optionLabel || 'label'"
              :option-value="field.optionValue || 'value'"
              :placeholder="field.placeholder || 'Pilih'"
              show-clear
              fluid
            />
            <MultiSelect
              v-else-if="field.type === 'multiselect'"
              :id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
              :options="field.options || selectOptions[field.key] || []"
              :option-label="field.optionLabel || 'label'"
              :option-value="field.optionValue || 'value'"
              :placeholder="field.placeholder || 'Pilih'"
              display="chip"
              filter
              fluid
            />
            <ToggleSwitch
              v-else-if="field.type === 'toggle'"
              :input-id="`emp-${option}-${field.key}`"
              v-model="form[field.key]"
            />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveForm" />
      </template>
    </AppModalDialog>

    <EprocMasterChildPane
      v-if="child && childParent"
      v-model:visible="showChild"
      :module-id="moduleId"
      :child="child"
      :parent-pk="pk"
      :parent-row="childParent"
      @changed="onChildChanged"
    />
  </div>
</template>

<style scoped>
.eproc-master-page {
  color: var(--fw-text, var(--p-text-color, #0f172a));
}

.emp-card-head {
  width: 100%;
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
</style>
