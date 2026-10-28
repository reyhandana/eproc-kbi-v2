<script setup>
/**
 * Dialog CRUD anak (nested) untuk EprocMasterPage — daftar + form modal.
 */
import { computed, inject, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from './eprocMdHelpers.ts';

const props = defineProps({
  /** ID modul dispatcher (sama dengan halaman induk). */
  moduleId: { type: String, required: true },
  /** Konfigurasi CRUD anak. */
  child: { type: Object, required: true },
  /** Nama kolom PK induk. */
  parentPk: { type: String, required: true },
  /** Baris induk aktif. */
  parentRow: { type: Object, required: true },
  /** Dialog daftar anak terbuka. */
  visible: { type: Boolean, default: false },
});

const emit = defineEmits(['update:visible', 'changed']);

const { module } = useApi();
const { can } = useRbac(props.moduleId);
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
/** Payload + user_jabatan_id dari induk EprocMasterPage. */
const withWorkContext = inject('eprocWithWorkContext', (p) => p || {});

/** Baris daftar anak. */
const childRows = ref([]);
/** Loading daftar anak. */
const childLoading = ref(false);
/** Dialog form anak terbuka. */
const showChildForm = ref(false);
/** Mode form anak create|edit. */
const childFormMode = ref('create');
/** Draft form anak. */
const childForm = ref({});
/** Menyimpan form anak. */
const childSaving = ref(false);

/** Boleh tambah anak. */
const canChildInsert = computed(() => can(`${props.child.option}_insert`));
/** Boleh ubah anak. */
const canChildUpdate = computed(() => can(`${props.child.option}_update`));
/** Boleh hapus anak. */
const canChildDelete = computed(() => can(`${props.child.option}_delete`));
/** Subtitle dialog dari label induk. */
const parentSubtitle = computed(() => {
  const labelKey = props.child.parentLabel;
  if (!labelKey || !props.parentRow) return '';
  return String(props.parentRow[labelKey] ?? '');
});
/** Sinkron v-model:visible dengan parent. */
const listVisible = computed({
  get: () => props.visible,
  set: (value) => emit('update:visible', value),
});

/** Nilai default satu field form anak. */
function defaultFieldValue(field) {
  if (field.type === 'toggle') return Boolean(field.default ?? false);
  if (field.type === 'number') return field.default ?? null;
  return field.default ?? '';
}

/** Objek form anak kosong dengan FK induk. */
function emptyChildForm() {
  const o = { [props.child.fk]: props.parentRow[props.parentPk] };
  for (const field of props.child.fields) {
    o[field.key] = defaultFieldValue(field);
  }
  return o;
}

/** Teks sel tabel anak. */
function cellText(row, col) {
  const v = row[col.field];
  if (col.boolean) return v ? 'Ya' : 'Tidak';
  if (v === null || v === undefined || v === '') return '—';
  return String(v);
}

/** Muat daftar anak untuk induk aktif. */
async function loadChildList() {
  if (!props.child || !props.parentRow) return;
  childLoading.value = true;
  try {
    const res = await module(
      props.moduleId,
      props.child.option,
      'list',
      withWorkContext({
        page: 1,
        limit: 200,
        [props.child.fk]: props.parentRow[props.parentPk],
      }),
    );
    childRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    childRows.value = [];
  } finally {
    childLoading.value = false;
  }
}

/** Buka form tambah anak. */
function openChildCreate() {
  childFormMode.value = 'create';
  childForm.value = emptyChildForm();
  showChildForm.value = true;
}

/** Buka form ubah anak. */
function openChildEdit(row) {
  childFormMode.value = 'edit';
  childForm.value = { ...emptyChildForm(), ...row };
  showChildForm.value = true;
}

/** Simpan create/update anak. */
async function saveChildForm() {
  childSaving.value = true;
  try {
    const action = childFormMode.value === 'edit' ? 'update' : 'insert';
    await module(
      props.moduleId,
      props.child.option,
      action,
      withWorkContext({ ...childForm.value }),
    );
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

/** Konfirmasi dan hapus baris anak. */
async function handleChildDelete(row) {
  const ok = await confirmDelete('Hapus data?', 'Data yang dihapus tidak dapat dikembalikan.');
  if (!ok) return;
  try {
    await module(
      props.moduleId,
      props.child.option,
      'delete',
      withWorkContext({
        [props.child.pk]: row[props.child.pk],
      }),
    );
    toast.success('Data dihapus.');
    await loadChildList();
    emit('changed');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

watch(
  () => props.visible,
  (open) => {
    if (open) {
      void loadChildList();
    }
  },
);

watch(
  () => props.parentRow?.[props.parentPk],
  () => {
    if (props.visible) {
      void loadChildList();
    }
  },
);
</script>

<template>
  <AppModalDialog
    v-model:visible="listVisible"
    variant="info"
    icon="pi pi-list"
    :title="child.title"
    :subtitle="parentSubtitle"
    size="form"
    maximizable
  >
    <div class="emp-child-host fw-dialog-host">
      <div class="flex justify-content-end">
        <Button
          v-if="canChildInsert"
          :label="child.addLabel || 'Tambah'"
          icon="pi pi-plus"
          size="small"
          @click="openChildCreate"
        />
      </div>
      <DataTable
        :value="childRows"
        :loading="childLoading"
        :data-key="child.pk"
        class="p-datatable-sm"
        scrollable
        scroll-height="flex"
      >
        <Column
          v-for="col in child.columns"
          :key="col.field"
          :field="col.field"
          :header="col.header"
        >
          <template #body="{ data }">
            <Tag
              v-if="col.boolean"
              :value="cellText(data, col)"
              :severity="data[col.field] ? 'success' : 'secondary'"
            />
            <span v-else>{{ cellText(data, col) }}</span>
          </template>
        </Column>
        <Column header="" style="width: 6.5rem" body-class="text-right">
          <template #body="{ data }">
            <div class="emp-row-actions">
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
    :key="showChildForm ? 'child-form' : 'child-form-idle'"
    v-model:visible="showChildForm"
    variant="primary"
    icon="pi pi-pencil"
    :title="childFormMode === 'edit' ? 'Ubah' : 'Tambah'"
    size="md"
  >
    <div class="fw-dialog-host">
      <div class="emp-form-grid">
        <div
          v-for="field in child.fields"
          :key="field.key"
          class="emp-field"
          :class="{ 'emp-field--full': field.full }"
        >
          <label :for="`emp-child-${field.key}`">
            {{ field.label }}
            <span v-if="field.required" class="emp-req">*</span>
          </label>
          <InputText
            v-if="field.type === 'text' || field.type === 'string' || !field.type"
            :id="`emp-child-${field.key}`"
            v-model="childForm[field.key]"
            fluid
          />
          <InputNumber
            v-else-if="field.type === 'number'"
            :id="`emp-child-${field.key}`"
            v-model="childForm[field.key]"
            fluid
            :min="field.min"
            :max="field.max"
            :min-fraction-digits="field.fraction || 0"
            :max-fraction-digits="field.fraction || 0"
          />
          <ToggleSwitch
            v-else-if="field.type === 'toggle'"
            :input-id="`emp-child-${field.key}`"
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
</template>

<style scoped>
.emp-child-host {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  min-height: 16rem;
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
