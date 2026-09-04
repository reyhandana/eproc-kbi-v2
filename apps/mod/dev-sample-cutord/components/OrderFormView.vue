<script setup>
/**
 * Form create/edit order — embedded di DscModalDialog.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { ORDER_STATUS_LABEL, PAYMENT_METHOD_LABEL, unwrapList } from '../helpers.ts';

const props = defineProps({
  /** Mode edit bila ada id order. */
  orderId: { type: [Number, null], default: null },
  /** Baris order untuk prefill edit (opsional). */
  orderRow: { type: Object, default: null },
  /** Preselect pelanggan saat create. */
  preselectCustomerId: { type: [Number, null], default: null },
});

const emit = defineEmits(['cancel', 'saved', 'saving']);

/** ID modul. */
const MODULE_ID = 'dev-sample-cutord';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();

/** Loading opsi pelanggan / baris. */
const loading = ref(false);
/** Menyimpan ke API. */
const saving = ref(false);
/** Error validasi. */
const formError = ref('');
/** Opsi pelanggan. */
const customerOptions = ref([]);
/** Loading filter pelanggan. */
const customerOptionsLoading = ref(false);
/** Timer debounce filter pelanggan. */
let customerFilterTimer = null;

/** State form order. */
const form = reactive({
  id: null,
  customer_id: null,
  order_number: '',
  order_date: new Date(),
  total_amount: 0,
  order_status: 'PENDING',
  payment_method: 'TRANSFER',
  shipping_city: '',
  shipping_country: '',
  notes: '',
});

/** Opsi status order (label UI). */
const statusOptions = Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => ({ label, value }));
/** Opsi metode bayar (label UI). */
const paymentOptions = Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ label, value }));

/** Mode edit. */
const isEdit = computed(() => props.orderId != null || (props.orderRow && props.orderRow.id != null));

/** YYYY-MM-DD dari Date/string. */
function toYmd(value) {
  if (value == null || value === '') return null;
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/** Muat picklist pelanggan. */
async function loadCustomerOptions(keyword = '') {
  if (!can('customer_list')) return;
  customerOptionsLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'customer', 'list', {
      keyword: keyword || undefined,
      limit: 120,
    });
    customerOptions.value = unwrapList(res.result);
  } catch {
    customerOptions.value = [];
  } finally {
    customerOptionsLoading.value = false;
  }
}

/** Debounce filter Select pelanggan. */
function onCustomerFilter(event) {
  const kw = event?.value != null ? String(event.value) : '';
  clearTimeout(customerFilterTimer);
  customerFilterTimer = setTimeout(() => loadCustomerOptions(kw), 280);
}

/** Pastikan opsi pelanggan dari baris order ada di list. */
function ensureCustomerOptionFromRow(row) {
  if (!row?.customer_id) return;
  const exists = customerOptions.value.some((o) => o.id === row.customer_id);
  if (exists) return;
  customerOptions.value = [
    {
      id: row.customer_id,
      code: row.customer_code,
      name: row.customer_name,
      company: row.customer_company || '',
      label: row.customer_company
        ? `${row.customer_code} — ${row.customer_name} (${row.customer_company})`
        : `${row.customer_code} — ${row.customer_name}`,
    },
    ...customerOptions.value,
  ];
}

/** Isi form dari baris / defaults. */
async function boot() {
  loading.value = true;
  formError.value = '';
  try {
    if (can('customer_list')) await loadCustomerOptions('');
    const row = props.orderRow;
    if (isEdit.value && row) {
      ensureCustomerOptionFromRow(row);
      form.id = row.id;
      form.customer_id = row.customer_id;
      form.order_number = row.order_number ?? '';
      form.order_date = row.order_date ? new Date(row.order_date) : new Date();
      form.total_amount = row.total_amount ?? 0;
      form.order_status = row.order_status || 'PENDING';
      form.payment_method = row.payment_method || 'TRANSFER';
      form.shipping_city = row.shipping_city ?? '';
      form.shipping_country = row.shipping_country ?? '';
      form.notes = '';
    } else {
      form.id = null;
      form.customer_id = props.preselectCustomerId ?? null;
      form.order_number = '';
      form.order_date = new Date();
      form.total_amount = 0;
      form.order_status = 'PENDING';
      form.payment_method = 'TRANSFER';
      form.shipping_city = '';
      form.shipping_country = '';
      form.notes = '';
    }
  } finally {
    loading.value = false;
  }
}

/** Validasi minimal. */
function validate() {
  if (!isEdit.value && !form.customer_id) return 'Pilih pelanggan.';
  if (form.total_amount == null || Number(form.total_amount) < 0) return 'Total tidak valid.';
  if (!form.order_status) return 'Status wajib dipilih.';
  if (!form.payment_method) return 'Metode pembayaran wajib dipilih.';
  return '';
}

/** Simpan order (dipanggil dari footer modal parent). */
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
    if (isEdit.value) {
      await module(MODULE_ID, 'order', 'update', {
        id: form.id,
        order_date: toYmd(form.order_date),
        total_amount: form.total_amount,
        status: form.order_status,
        payment_method: form.payment_method,
        shipping_city: form.shipping_city,
        shipping_country: form.shipping_country,
        notes: form.notes,
      });
      toast.success('Order diperbarui.');
    } else {
      await module(MODULE_ID, 'order', 'insert', {
        customer_id: form.customer_id,
        order_date: toYmd(form.order_date),
        total_amount: form.total_amount,
        status: form.order_status,
        payment_method: form.payment_method,
        shipping_city: form.shipping_city,
        shipping_country: form.shipping_country,
        notes: form.notes,
      });
      toast.success('Order ditambahkan.');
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
  () => [props.orderId, props.orderRow, props.preselectCustomerId],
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

      <div v-if="isEdit" class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-order-no">No. order</label>
        <InputText id="dsc-order-no" v-model="form.order_number" disabled class="w-full" size="small" />
      </div>

      <div v-if="!isEdit" class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-order-cust">Pelanggan</label>
        <Select
          id="dsc-order-cust"
          v-model="form.customer_id"
          :options="customerOptions"
          option-label="label"
          option-value="id"
          placeholder="Pilih pelanggan"
          class="w-full"
          size="small"
          filter
          :loading="customerOptionsLoading"
          :virtual-scroller-options="{ itemSize: 32 }"
          show-clear
          @filter="onCustomerFilter"
        />
      </div>

      <div class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-order-date">Tanggal order</label>
        <DatePicker id="dsc-order-date" v-model="form.order_date" date-format="dd/mm/yy" class="w-full" size="small" />
      </div>

      <div class="flex flex-column gap-1 mb-3">
        <label class="text-sm font-medium text-color-secondary" for="dsc-order-amt">Total</label>
        <InputNumber
          id="dsc-order-amt"
          v-model="form.total_amount"
          input-id="dsc-order-amt-in"
          class="w-full"
          :min="0"
          :max-fraction-digits="2"
          locale="id-ID"
        />
      </div>

      <div class="grid mb-3">
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-order-st">Status</label>
          <Select
            id="dsc-order-st"
            v-model="form.order_status"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            class="w-full"
            size="small"
          />
        </div>
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-order-pay">Bayar</label>
          <Select
            id="dsc-order-pay"
            v-model="form.payment_method"
            :options="paymentOptions"
            option-label="label"
            option-value="value"
            class="w-full"
            size="small"
          />
        </div>
      </div>

      <div class="grid mb-3">
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-order-city">Kota kirim</label>
          <InputText id="dsc-order-city" v-model="form.shipping_city" class="w-full" size="small" />
        </div>
        <div class="col-12 md:col-6 flex flex-column gap-1">
          <label class="text-sm font-medium text-color-secondary" for="dsc-order-ctry">Negara kirim</label>
          <InputText id="dsc-order-ctry" v-model="form.shipping_country" class="w-full" size="small" />
        </div>
      </div>

      <div class="flex flex-column gap-1">
        <label class="text-sm font-medium text-color-secondary" for="dsc-order-notes">Catatan</label>
        <Textarea id="dsc-order-notes" v-model="form.notes" rows="2" class="w-full" auto-resize />
      </div>
    </template>
  </div>
</template>
