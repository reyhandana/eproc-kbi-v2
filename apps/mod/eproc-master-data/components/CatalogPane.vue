<script setup>
/**
 * Panel CRUD katalog tenant/global: tabel, cari, paginator, form modal, aksi anak.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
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
import { profilBolehDitawarkanSebagaiDefault, unwrapList } from '../helpers.ts';

const props = defineProps({
  /** option dispatcher (metode, tahap, …). */
  option: { type: String, required: true },
  /** Nama kolom PK. */
  pk: { type: String, required: true },
  /** Judul panel. */
  title: { type: String, required: true },
  /** Placeholder pencarian. */
  searchPlaceholder: { type: String, default: 'Cari…' },
  /** Label paginator. */
  recordLabel: { type: String, default: 'data' },
  /** Kolom tabel. */
  columns: { type: Array, required: true },
  /** Field form create/edit. */
  fields: { type: Array, required: true },
  /** Filter tetap ke API (mis. tahap_id). */
  extraParams: { type: Object, default: () => ({}) },
  /** Konfigurasi CRUD anak (dokumen/kriteria). */
  child: { type: Object, default: null },
  /** Label tombol tambah. */
  addLabel: { type: String, default: 'Tambah' },
});

const emit = defineEmits(['changed']);

/** ID modul layar ini. */
const MODULE_ID = 'eproc-master-data';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Baris halaman ini. */
const rows = ref([]);
/** Total server. */
const total = ref(0);
/** Loading tabel. */
const loading = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword yang dikirim API + highlight. */
const appliedKeyword = ref('');
/** Dialog form. */
const showForm = ref(false);
/** Mode create|edit. */
const formMode = ref('create');
/** Draft form. */
const form = ref({});
/** Menyimpan form. */
const saving = ref(false);
/** Opsi select yang di-load. */
const selectOptions = ref({});
/** Dialog anak terbuka. */
const showChild = ref(false);
/** Baris induk untuk CRUD anak. */
const childParent = ref(null);
/** Baris anak. */
const childRows = ref([]);
/** Total anak. */
const childTotal = ref(0);
/** Loading anak. */
const childLoading = ref(false);
/** Form anak. */
const showChildForm = ref(false);
/** Mode form anak. */
const childFormMode = ref('create');
/** Draft form anak. */
const childForm = ref({});
/** Menyimpan form anak. */
const childSaving = ref(false);

/** Boleh tambah. */
const canInsert = computed(() => can(`${props.option}_insert`));
/** Boleh ubah. */
const canUpdate = computed(() => can(`${props.option}_update`));
/** Boleh hapus. */
const canDelete = computed(() => can(`${props.option}_delete`));
/** Boleh CRUD anak. */
const canChildInsert = computed(() => (props.child ? can(`${props.child.option}_insert`) : false));
/** Boleh ubah anak. */
const canChildUpdate = computed(() => (props.child ? can(`${props.child.option}_update`) : false));
/** Boleh hapus anak. */
const canChildDelete = computed(() => (props.child ? can(`${props.child.option}_delete`) : false));

/** Nilai default satu field. */
function defaultFieldValue(field) {
  if (field.type === 'toggle') return Boolean(field.default ?? false);
  if (field.type === 'number') return field.default ?? null;
  return field.default ?? (field.type === 'select' ? null : '');
}

/** Objek form kosong. */
function emptyForm() {
  const o = {};
  for (const field of props.fields) {
    o[field.key] = defaultFieldValue(field);
  }
  return o;
}

/** Muat opsi Select dari API bila field.loadOption ada. */
async function loadSelectOptions() {
  const next = {};
  for (const field of props.fields) {
    if (field.type !== 'select' || !field.loadOption) continue;
    const res = await module(MODULE_ID, field.loadOption, field.loadAction || 'list', {
      page: 1,
      limit: 200,
    });
    let opts = unwrapList(res.result);
    // Select default tidak menawarkan profil nonaktif (nilai lama tetap tampil saat edit).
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

/** Muat daftar utama. */
async function loadList() {
  loading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, props.option, 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
      ...props.extraParams,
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

/** Terapkan keyword dan muat ulang. */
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

/** Buka form ubah. */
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

/** Simpan create/update. */
async function saveForm() {
  saving.value = true;
  try {
    const action = formMode.value === 'edit' ? 'update' : 'insert';
    await module(MODULE_ID, props.option, action, { ...form.value });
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

/** Konfirmasi dan hapus baris. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus data?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    await module(MODULE_ID, props.option, 'delete', { [props.pk]: row[props.pk] });
    toast.success('Data dihapus.');
    emit('changed');
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Tampilkan nilai sel (boolean → tag). */
function cellText(row, col) {
  const v = row[col.field];
  if (col.boolean) return v ? 'Ya' : 'Tidak';
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

/** Buka dialog anak untuk baris induk. */
async function openChild(row) {
  childParent.value = row;
  showChild.value = true;
  await loadChildList();
}

/** Muat daftar anak. */
async function loadChildList() {
  if (!props.child || !childParent.value) return;
  childLoading.value = true;
  try {
    const res = await module(MODULE_ID, props.child.option, 'list', {
      page: 1,
      limit: 200,
      [props.child.fk]: childParent.value[props.pk],
    });
    childRows.value = unwrapList(res.result);
    childTotal.value = Number(res.total ?? childRows.value.length);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    childRows.value = [];
  } finally {
    childLoading.value = false;
  }
}

/** Form anak kosong. */
function emptyChildForm() {
  const o = { [props.child.fk]: childParent.value[props.pk] };
  for (const field of props.child.fields) {
    o[field.key] = defaultFieldValue(field);
  }
  return o;
}

/** Buka tambah anak. */
function openChildCreate() {
  childFormMode.value = 'create';
  childForm.value = emptyChildForm();
  showChildForm.value = true;
}

/** Buka ubah anak. */
function openChildEdit(row) {
  childFormMode.value = 'edit';
  childForm.value = { ...emptyChildForm(), ...row };
  showChildForm.value = true;
}

/** Simpan anak. */
async function saveChildForm() {
  childSaving.value = true;
  try {
    const action = childFormMode.value === 'edit' ? 'update' : 'insert';
    await module(MODULE_ID, props.child.option, action, { ...childForm.value });
    toast.success(childFormMode.value === 'edit' ? 'Data diperbarui.' : 'Data disimpan.');
    showChildForm.value = false;
    await loadChildList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    childSaving.value = false;
  }
}

/** Hapus baris anak. */
async function handleChildDelete(row) {
  const ok = await confirmDelete('Hapus data?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    await module(MODULE_ID, props.child.option, 'delete', { [props.child.pk]: row[props.child.pk] });
    toast.success('Data dihapus.');
    await loadChildList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(
  () => props.extraParams,
  () => {
    first.value = 0;
    loadList();
  },
  { deep: true },
);

onMounted(loadList);

defineExpose({ reload: loadList });
</script>

<template>
  <div class="emd-pane">
    <div class="emd-toolbar">
      <AppTableSearchBar :loading="loading" :show-filter="false" @search="handleSearch">
        <template #search>
          <InputText
            v-model="keyword"
            :placeholder="searchPlaceholder"
            size="small"
            class="w-full"
            style="min-width: 12rem; max-width: 22rem"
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
            :label="addLabel"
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
        :data-key="pk"
        scrollable
        scroll-height="flex"
        striped-rows
        row-hover
        class="emd-table p-datatable-sm"
      >
        <Column header="No." style="width: 3rem" header-class="text-center" body-class="text-center">
          <template #body="{ index }">{{ first + index + 1 }}</template>
        </Column>
        <Column
          v-for="col in columns"
          :key="col.field"
          :field="col.field"
          :header="col.header"
          :style="col.style || 'min-width: 8rem'"
        >
          <template #body="{ data }">
            <Tag v-if="col.boolean" :value="cellText(data, col)" :severity="data[col.field] ? 'success' : 'secondary'" />
            <AppHighlightText v-else-if="col.highlight" :text="cellText(data, col)" :keyword="appliedKeyword" />
            <span v-else>{{ cellText(data, col) }}</span>
          </template>
        </Column>
        <Column header="" style="width: 8.5rem" body-class="text-right">
          <template #body="{ data }">
            <div class="emd-row-actions">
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
          <div class="emd-empty" role="status">
            <img :src="emptyTableImg" alt="" class="emd-empty-illust" width="220" height="140" />
            <h3 class="emd-empty-title">Belum ada data</h3>
            <p>{{ title }} masih kosong. Tambahkan entri baru bila Anda berhak mengubah katalog ini.</p>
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
        :record-label="recordLabel"
        @page="onPage"
      />
    </footer>

    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="formMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="formMode === 'edit' ? `Ubah ${title}` : `Tambah ${title}`"
      size="form"
      maximizable
    >
      <div class="module-eproc-master-data fw-dialog-host">
        <div class="emd-form-grid">
          <div
            v-for="field in fields"
            :key="field.key"
            class="emd-field"
            :class="{ 'emd-field--full': field.full }"
          >
            <label :for="`emd-${option}-${field.key}`">
              {{ field.label }}
              <span v-if="field.required" class="emd-req">*</span>
            </label>
            <InputText
              v-if="field.type === 'text' || !field.type"
              :id="`emd-${option}-${field.key}`"
              v-model="form[field.key]"
              fluid
            />
            <Textarea
              v-else-if="field.type === 'textarea'"
              :id="`emd-${option}-${field.key}`"
              v-model="form[field.key]"
              rows="3"
              fluid
            />
            <InputNumber
              v-else-if="field.type === 'number'"
              :id="`emd-${option}-${field.key}`"
              v-model="form[field.key]"
              fluid
              :min="field.min"
              :max="field.max"
              :min-fraction-digits="field.fraction || 0"
              :max-fraction-digits="field.fraction || 0"
            />
            <Select
              v-else-if="field.type === 'select'"
              :id="`emd-${option}-${field.key}`"
              v-model="form[field.key]"
              :options="field.options || selectOptions[field.key] || []"
              :option-label="field.optionLabel || 'label'"
              :option-value="field.optionValue || 'value'"
              :placeholder="field.placeholder || 'Pilih'"
              show-clear
              fluid
            />
            <ToggleSwitch
              v-else-if="field.type === 'toggle'"
              :input-id="`emd-${option}-${field.key}`"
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

    <AppModalDialog
      v-if="child"
      v-model:visible="showChild"
      variant="info"
      icon="pi pi-list"
      :title="child.title"
      :subtitle="childParent ? String(childParent[child.parentLabel] || '') : ''"
      size="form"
      maximizable
    >
      <div class="module-eproc-master-data fw-dialog-host emd-nested">
        <div class="flex justify-content-end">
          <Button
            v-if="canChildInsert"
            :label="child.addLabel || 'Tambah'"
            icon="pi pi-plus"
            size="small"
            @click="openChildCreate"
          />
        </div>
        <DataTable :value="childRows" :loading="childLoading" :data-key="child.pk" class="p-datatable-sm">
          <Column
            v-for="col in child.columns"
            :key="col.field"
            :field="col.field"
            :header="col.header"
          >
            <template #body="{ data }">
              <Tag v-if="col.boolean" :value="data[col.field] ? 'Ya' : 'Tidak'" :severity="data[col.field] ? 'success' : 'secondary'" />
              <span v-else>{{ data[col.field] ?? '—' }}</span>
            </template>
          </Column>
          <Column header="" style="width: 6.5rem" body-class="text-right">
            <template #body="{ data }">
              <div class="emd-row-actions">
                <Button
                  v-if="canChildUpdate"
                  icon="pi pi-pencil"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah"
                  @click="openChildEdit(data)"
                />
                <Button
                  v-if="canChildDelete"
                  icon="pi pi-trash"
                  text
                  rounded
                  size="small"
                  severity="danger"
                  aria-label="Hapus"
                  @click="handleChildDelete(data)"
                />
              </div>
            </template>
          </Column>
          <template #empty>
            <p class="text-color-secondary m-3">Belum ada data pada daftar ini.</p>
          </template>
        </DataTable>
      </div>
    </AppModalDialog>

    <AppModalDialog
      v-if="child"
      :key="showChildForm ? 'child-form' : 'child-form-idle'"
      v-model:visible="showChildForm"
      variant="primary"
      icon="pi pi-pencil"
      :title="childFormMode === 'edit' ? 'Ubah' : 'Tambah'"
      size="md"
    >
      <div class="module-eproc-master-data fw-dialog-host">
        <div class="emd-form-grid">
          <div
            v-for="field in child?.fields || []"
            :key="field.key"
            class="emd-field"
            :class="{ 'emd-field--full': field.full }"
          >
            <label :for="`emd-child-${field.key}`">
              {{ field.label }}
              <span v-if="field.required" class="emd-req">*</span>
            </label>
            <InputText
              v-if="field.type === 'text' || !field.type"
              :id="`emd-child-${field.key}`"
              v-model="childForm[field.key]"
              fluid
            />
            <InputNumber
              v-else-if="field.type === 'number'"
              :id="`emd-child-${field.key}`"
              v-model="childForm[field.key]"
              fluid
              :min="field.min"
              :max="field.max"
              :min-fraction-digits="field.fraction || 0"
              :max-fraction-digits="field.fraction || 0"
            />
            <ToggleSwitch
              v-else-if="field.type === 'toggle'"
              :input-id="`emd-child-${field.key}`"
              v-model="childForm[field.key]"
            />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showChildForm = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="childSaving" @click="saveChildForm" />
      </template>
    </AppModalDialog>
  </div>
</template>
