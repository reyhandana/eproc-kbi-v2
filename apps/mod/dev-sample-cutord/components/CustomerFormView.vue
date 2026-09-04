<script setup>
/**
 * Form create/edit pelanggan — embedded di DscModalDialog.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { CUSTOMER_STATUS_LABEL } from '../helpers.ts';

const props = defineProps({
  /** ID pelanggan untuk mode edit (null = create). */
  customerId: { type: [Number, null], default: null },
});

const emit = defineEmits(['cancel', 'saved', 'saving']);

/** ID modul. */
const MODULE_ID = 'dev-sample-cutord';

const { module } = useApi();
const toast = useToast();
const { formatUserFacingError } = useUtils();

/** Loading muat data edit. */
const loading = ref(false);
/** Menyimpan ke API. */
const saving = ref(false);
/** Error validasi / API. */
const formError = ref('');

/** State form pelanggan. */
const form = reactive({
  id: null,
  code: '',
  name: '',
  company: '',
  country: '',
  city: '',
  representative: '',
  email: '',
  phone: '',
  status: 'ACTIVE',
  verified: false,
  date_added: new Date(),
  avatar_url: '',
  notes: '',
  rating: null,
});

/** Opsi status (LEAD = PROSPECT). */
const statusOptions = Object.entries(CUSTOMER_STATUS_LABEL).map(([value, label]) => ({ label, value }));
/** Opsi rating. */
const ratingOptions = [
  { label: '—', value: null },
  { label: '1', value: 1 },
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4', value: 4 },
  { label: '5', value: 5 },
];

/** Mode edit. */
const isEdit = computed(() => props.customerId != null);

/** YYYY-MM-DD dari Date/string. */
function toYmd(value) {
  if (value == null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Reset form create. */
function resetForm() {
  form.id = null;
  form.code = '';
  form.name = '';
  form.company = '';
  form.country = '';
  form.city = '';
  form.representative = '';
  form.email = '';
  form.phone = '';
  form.status = 'ACTIVE';
  form.verified = false;
  form.date_added = new Date();
  form.avatar_url = '';
  form.notes = '';
  form.rating = null;
}

/** Muat / reset form. */
async function boot() {
  loading.value = true;
  formError.value = '';
  try {
    if (isEdit.value) {
      const res = await module(MODULE_ID, 'customer', 'get', { id: props.customerId });
      const payload = res.result ?? {};
      const c = payload.result ?? payload;
      if (!c || c.id == null) throw new Error('Data pelanggan tidak ditemukan');
      form.id = c.id;
      form.code = c.code ?? '';
      form.name = c.name ?? '';
      form.company = c.company ?? '';
      form.country = c.country ?? '';
      form.city = c.city ?? '';
      form.representative = c.representative ?? '';
      form.email = c.email ?? '';
      form.phone = c.phone ?? '';
      form.status = c.status ?? 'ACTIVE';
      form.verified = !!c.verified;
      form.date_added = c.date_added ? new Date(c.date_added) : new Date();
      form.avatar_url = c.avatar_url ?? '';
      form.notes = c.notes ?? '';
      form.rating = c.rating != null ? Number(c.rating) : null;
    } else {
      resetForm();
    }
  } catch (e) {
    formError.value = formatUserFacingError(e);
    toast.error(formError.value);
  } finally {
    loading.value = false;
  }
}

/** Validasi minimal. */
function validate() {
  if (!(form.name ?? '').trim()) return 'Nama pelanggan wajib diisi.';
  return '';
}

/** Simpan pelanggan. */
async function save() {
  const err = validate();
  if (err) {
    formError.value = err;
    return false;
  }
  saving.value = true;
  emit('saving', true);
  formError.value = '';
  try {
    const base = {
      name: form.name.trim(),
      company: form.company,
      country: form.country,
      city: form.city,
      representative: form.representative,
      email: form.email,
      phone: form.phone,
      status: form.status,
      verified: form.verified,
      date_added: toYmd(form.date_added),
      avatar_url: form.avatar_url,
      notes: form.notes,
      rating: form.rating === null || form.rating === '' ? null : Number(form.rating),
    };
    if (isEdit.value) {
      await module(MODULE_ID, 'customer', 'update', { id: form.id, ...base });
      toast.success('Pelanggan diperbarui.');
    } else {
      await module(MODULE_ID, 'customer', 'insert', {
        code: (form.code ?? '').trim(),
        ...base,
      });
      toast.success('Pelanggan ditambahkan.');
    }
    emit('saved');
    return true;
  } catch (e) {
    formError.value = formatUserFacingError(e);
    toast.error(formError.value);
    return false;
  } finally {
    saving.value = false;
    emit('saving', false);
  }
}

watch(
  () => props.customerId,
  () => {
    void boot();
  },
);

onMounted(() => {
  void boot();
});

defineExpose({ save, saving });
</script>

<template>
  <div class="dsc-form-layout dsc-form-layout--modal">
    <div v-if="loading" class="flex justify-content-center p-4">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
    </div>
    <template v-else>
      <Message v-if="formError" severity="error" :closable="false" class="mb-3" size="small">{{ formError }}</Message>

      <div v-if="!isEdit" class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-cust-code">Kode (opsional)</label>
        <InputText id="dsc-cust-code" v-model="form.code" class="w-full" size="small" placeholder="Kosongkan untuk otomatis" />
      </div>
      <div v-else class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-cust-code-ro">Kode</label>
        <InputText id="dsc-cust-code-ro" v-model="form.code" disabled class="w-full" size="small" />
      </div>

      <div class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-cust-name">Nama</label>
        <InputText id="dsc-cust-name" v-model="form.name" class="w-full" size="small" />
      </div>

      <div class="grid mb-3">
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-co">Perusahaan</label>
          <InputText id="dsc-cust-co" v-model="form.company" class="w-full" size="small" />
        </div>
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-email">Email</label>
          <InputText id="dsc-cust-email" v-model="form.email" class="w-full" size="small" />
        </div>
      </div>

      <div class="grid mb-3">
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-city">Kota</label>
          <InputText id="dsc-cust-city" v-model="form.city" class="w-full" size="small" />
        </div>
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-country">Negara</label>
          <InputText id="dsc-cust-country" v-model="form.country" class="w-full" size="small" />
        </div>
      </div>

      <div class="grid mb-3">
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-phone">Telepon</label>
          <InputText id="dsc-cust-phone" v-model="form.phone" class="w-full" size="small" />
        </div>
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-rep">Representatif</label>
          <InputText id="dsc-cust-rep" v-model="form.representative" class="w-full" size="small" />
        </div>
      </div>

      <div class="grid mb-3">
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-st">Status</label>
          <Select
            id="dsc-cust-st"
            v-model="form.status"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            class="w-full"
            size="small"
          />
        </div>
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-cust-rating">Rating</label>
          <Select
            id="dsc-cust-rating"
            v-model="form.rating"
            :options="ratingOptions"
            option-label="label"
            option-value="value"
            placeholder="Opsional"
            class="w-full"
            size="small"
            show-clear
          />
        </div>
      </div>

      <div class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-cust-added">Tanggal daftar</label>
        <DatePicker id="dsc-cust-added" v-model="form.date_added" date-format="dd/mm/yy" class="w-full" size="small" />
      </div>

      <div class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-cust-avatar">URL avatar</label>
        <InputText id="dsc-cust-avatar" v-model="form.avatar_url" class="w-full" size="small" />
      </div>

      <div class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-cust-notes">Catatan</label>
        <Textarea id="dsc-cust-notes" v-model="form.notes" rows="2" class="w-full" auto-resize />
      </div>

      <div class="flex align-items-center gap-2">
        <Checkbox v-model="form.verified" input-id="dsc-cust-verified" binary />
        <label for="dsc-cust-verified" class="text-sm cursor-pointer">Terverifikasi</label>
      </div>
    </template>
  </div>
</template>
