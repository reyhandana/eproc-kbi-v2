<script setup>
/**
 * Form create/edit order — layout 2 kolom; embedded untuk modal.
 */
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { paymentMethodLabel, unwrapList } from '../helpers.ts';
import RefStarRating from './RefStarRating.vue';
import RefStatusTag from './RefStatusTag.vue';
import RefVerifiedMark from './RefVerifiedMark.vue';

const props = defineProps({
  /** Preselect customer dari detail/list (create). */
  customerId: { type: [Number, null], default: null },
  /** ID order untuk mode edit. */
  orderId: { type: [Number, null], default: null },
  /** Tanpa header halaman (untuk Dialog modal). */
  embedded: { type: Boolean, default: false },
});

const emit = defineEmits(['cancel', 'saved']);

/** ID modul. */
const MODULE_ID = 'dev-ref-customer';
/** Key draft order. */
const DRAFT_KEY = 'drc-order-draft';

const { module } = useApi();
const toast = useToast();
const { formatCurrency, formatDate, formatUserFacingError } = useUtils();

/** Mode edit bila ada orderId. */
const isEdit = computed(() => Number(props.orderId) > 0);
/** Loading boot. */
const loading = ref(false);
/** Saving. */
const saving = ref(false);
/** Error form. */
const formError = ref('');
/** Opsi picklist customer. */
const customerOptions = ref([]);
/** Detail customer terpilih (agregat). */
const selectedCustomer = ref(null);

/** Form order. */
const form = reactive({
  customer_id: null,
  order_number: '',
  order_date: new Date(),
  status: 'PENDING',
  payment_method: 'TRANSFER',
  total_amount: 0,
  shipping_country: 'Indonesia',
  shipping_city: 'Jakarta',
  shipping_address: '',
  notes: '',
});

/** Opsi status order. */
const statusOptions = [
  { label: 'PENDING', value: 'PENDING' },
  { label: 'PROCESSING', value: 'PROCESSING' },
  { label: 'SHIPPED', value: 'SHIPPED' },
  { label: 'COMPLETED', value: 'DELIVERED' },
  { label: 'CANCELLED', value: 'CANCELLED' },
  { label: 'RETURNED', value: 'RETURNED' },
];

/** Opsi payment. */
const paymentOptions = [
  { label: 'BANK TRANSFER', value: 'TRANSFER' },
  { label: 'CREDIT CARD', value: 'CREDIT_CARD' },
  { label: 'E-WALLET', value: 'EWALLET' },
  { label: 'CASH', value: 'COD' },
  { label: 'QRIS', value: 'QRIS' },
];

const countryOptions = ['Indonesia', 'Singapore', 'Malaysia', 'Thailand', 'Japan', 'Australia'];
const cityOptions = [
  'Jakarta',
  'Bandung',
  'Surabaya',
  'Medan',
  'Semarang',
  'Yogyakarta',
  'Denpasar',
  'Makassar',
  'Singapore',
  'Kuala Lumpur',
];

/** Panjang address / notes. */
const addressLen = computed(() => String(form.shipping_address ?? '').length);
const notesLen = computed(() => String(form.notes ?? '').length);

/** Checklist helpful info. */
const helpChecks = computed(() => {
  const requiredOk = !!form.customer_id && !!form.order_date && form.total_amount != null;
  const pendingPay = form.status === 'PENDING';
  return [
    {
      ok: requiredOk,
      warn: false,
      info: false,
      text: requiredOk
        ? 'Semua field wajib sudah diisi.'
        : 'Lengkapi pelanggan, tanggal, dan total amount.',
    },
    {
      ok: !pendingPay,
      warn: pendingPay,
      info: false,
      text: pendingPay
        ? 'Konfirmasi pembayaran masih pending.'
        : 'Status pesanan siap diproses.',
    },
    {
      ok: !!selectedCustomer.value?.verified,
      warn: false,
      info: false,
      text: selectedCustomer.value?.verified
        ? 'Pelanggan sudah terverifikasi.'
        : 'Pelanggan belum terverifikasi.',
    },
    {
      ok: false,
      warn: false,
      info: true,
      text: isEdit.value
        ? 'Perubahan akan langsung tersimpan ke data pesanan.'
        : 'Anda dapat menyimpan draft dan melanjutkan nanti.',
    },
  ];
});

/** Format Date → YYYY-MM-DD. */
function toYmd(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Parse ke Date. */
function parseToDate(v) {
  if (!v) return null;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  const d = new Date(`${String(v).slice(0, 10)}T12:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Muat picklist customer. */
async function loadPicklist(keyword = '') {
  const res = await module(MODULE_ID, 'customer', 'picklist', { keyword, limit: 100 });
  customerOptions.value = unwrapList(res.result).map((c) => ({
    ...c,
    label: c.label || `${c.name} (${c.code})`,
  }));
}

/** Muat detail customer untuk kartu + summary. */
async function loadSelectedCustomer(id) {
  if (!id) {
    selectedCustomer.value = null;
    return;
  }
  const res = await module(MODULE_ID, 'customer', 'get', { id });
  selectedCustomer.value = res.result ?? null;
  if (selectedCustomer.value && !isEdit.value) {
    if (!form.shipping_country && selectedCustomer.value.country) {
      form.shipping_country = selectedCustomer.value.country;
    }
    if (!form.shipping_city && selectedCustomer.value.city) {
      form.shipping_city = selectedCustomer.value.city;
    }
    if (selectedCustomer.value.preferred_payment && form.payment_method === 'TRANSFER') {
      form.payment_method = selectedCustomer.value.preferred_payment;
    }
  }
}

/** Generate nomor order. */
async function loadNextNumber() {
  const res = await module(MODULE_ID, 'order', 'next_number', {
    order_date: toYmd(form.order_date) || undefined,
  });
  form.order_number = String(res.result?.order_number ?? '');
}

/** Isi form dari payload order.get. */
function applyOrderRow(row) {
  form.customer_id = Number(row.customer_id) || null;
  form.order_number = String(row.order_number ?? '');
  form.order_date = parseToDate(row.order_date) || new Date();
  form.status = String(row.status || 'PENDING');
  form.payment_method = String(row.payment_method || 'TRANSFER');
  form.total_amount = Number(row.total_amount ?? 0);
  form.shipping_country = String(row.shipping_country || 'Indonesia');
  form.shipping_city = String(row.shipping_city || 'Jakarta');
  form.shipping_address = String(row.shipping_address || '');
  form.notes = String(row.notes || '');
}

/** Muat detail order untuk edit. */
async function loadOrder(id) {
  const res = await module(MODULE_ID, 'order', 'get', { id });
  const row = res.result ?? null;
  if (!row) throw new Error('Pesanan tidak ditemukan.');
  applyOrderRow(row);
}

/** Ganti customer di Select. */
async function onCustomerChange(id) {
  form.customer_id = id;
  await loadSelectedCustomer(id);
}

/** Filter picklist (ketik di Select filter). */
async function onCustomerFilter(event) {
  await loadPicklist(event.value ?? '');
}

/** Validasi. */
function validate() {
  if (!form.customer_id) return 'Pelanggan wajib dipilih.';
  if (!form.order_date) return 'Tanggal order wajib diisi.';
  if (form.total_amount == null || Number(form.total_amount) < 0) return 'Total amount tidak valid.';
  if (notesLen.value > 500) return 'Catatan maksimal 500 karakter.';
  if (addressLen.value > 255) return 'Alamat pengiriman terlalu panjang.';
  return '';
}

/** Simpan draft (hanya create). */
function saveDraft() {
  if (isEdit.value) return;
  const payload = {
    customer_id: form.customer_id,
    order_number: form.order_number,
    order_date: toYmd(form.order_date),
    status: form.status,
    payment_method: form.payment_method,
    total_amount: form.total_amount,
    shipping_country: form.shipping_country,
    shipping_city: form.shipping_city,
    shipping_address: form.shipping_address,
    notes: form.notes,
  };
  localStorage.setItem(DRAFT_KEY, JSON.stringify(payload));
  toast.success('Draft order tersimpan di perangkat ini.');
}

/** Muat draft. */
function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    form.customer_id = d.customer_id ?? null;
    form.order_number = d.order_number ?? '';
    form.order_date = parseToDate(d.order_date) || new Date();
    form.status = d.status || 'PENDING';
    form.payment_method = d.payment_method || 'TRANSFER';
    form.total_amount = Number(d.total_amount ?? 0);
    form.shipping_country = d.shipping_country || 'Indonesia';
    form.shipping_city = d.shipping_city || 'Jakarta';
    form.shipping_address = d.shipping_address || '';
    form.notes = d.notes || '';
    return true;
  } catch {
    return false;
  }
}

/** Hapus draft. */
function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}

/** Simpan order (insert / update). */
async function handleSave() {
  formError.value = '';
  const err = validate();
  if (err) {
    formError.value = err;
    toast.error(err);
    return;
  }
  saving.value = true;
  try {
    const payload = {
      customer_id: form.customer_id,
      order_number: form.order_number,
      order_date: toYmd(form.order_date),
      status: form.status,
      payment_method: form.payment_method,
      total_amount: form.total_amount,
      shipping_country: form.shipping_country,
      shipping_city: form.shipping_city,
      shipping_address: form.shipping_address,
      notes: form.notes,
    };
    let res;
    if (isEdit.value) {
      res = await module(MODULE_ID, 'order', 'update', { id: props.orderId, ...payload });
    } else {
      res = await module(MODULE_ID, 'order', 'insert', payload);
      clearDraft();
    }
    toast.success(res.message || (isEdit.value ? 'Pesanan berhasil diperbarui.' : 'Pesanan berhasil ditambahkan.'));
    emit('saved', {
      customer_id: form.customer_id,
      id: Number(res.result?.id ?? props.orderId) || null,
      order_number: form.order_number,
      mode: isEdit.value ? 'edit' : 'create',
    });
  } catch (e) {
    formError.value = formatUserFacingError(e);
    toast.error(formError.value);
  } finally {
    saving.value = false;
  }
}

/** Lokasi customer card. */
const customerLocation = computed(() => {
  const c = selectedCustomer.value;
  if (!c) return '—';
  return [c.city, c.country].filter(Boolean).join(', ') || '—';
});

watch(
  () => form.order_date,
  () => {
    if (isEdit.value || loading.value) return;
    if (!form.order_number) {
      void loadNextNumber();
    }
  },
);

onMounted(async () => {
  loading.value = true;
  try {
    await loadPicklist();
    if (isEdit.value) {
      await loadOrder(props.orderId);
    } else {
      const hadDraft = loadDraft();
      if (props.customerId && !hadDraft) {
        form.customer_id = props.customerId;
      }
    }
    if (form.customer_id && !customerOptions.value.some((c) => c.id === form.customer_id)) {
      await loadSelectedCustomer(form.customer_id);
      if (selectedCustomer.value) {
        customerOptions.value = [
          {
            ...selectedCustomer.value,
            label: `${selectedCustomer.value.name} (${selectedCustomer.value.code})`,
          },
          ...customerOptions.value,
        ];
      }
    } else if (form.customer_id) {
      await loadSelectedCustomer(form.customer_id);
    }
    if (!isEdit.value && !form.order_number) {
      await loadNextNumber();
    }
  } catch (e) {
    formError.value = formatUserFacingError(e);
    toast.error(formError.value);
  } finally {
    loading.value = false;
  }
});

defineExpose({
  handleSave,
  saveDraft,
});
</script>

<template>
  <div :class="embedded ? 'drc-form-embedded' : 'drc-page'">
    <div v-if="!embedded" class="drc-page-header">
      <div>
        <h1 class="drc-page-title">{{ isEdit ? 'Ubah Pesanan' : 'Tambah Pesanan' }}</h1>
        <p class="drc-breadcrumb">
          <button type="button" class="drc-crumb-link" @click="emit('cancel')">Pesanan</button>
          <span>{{ isEdit ? ' / Ubah' : ' / Baru' }}</span>
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <Button label="Batal" severity="secondary" text size="small" @click="emit('cancel')" />
        <Button
          v-if="!isEdit"
          label="Simpan Draft"
          icon="pi pi-save"
          severity="secondary"
          outlined
          size="small"
          @click="saveDraft"
        />
        <Button
          :label="isEdit ? 'Perbarui Pesanan' : 'Simpan Pesanan'"
          icon="pi pi-check"
          size="small"
          :loading="saving"
          @click="handleSave"
        />
      </div>
    </div>

    <Message v-if="formError" severity="error" class="w-full" :closable="false">{{ formError }}</Message>

    <div v-if="loading" class="drc-card drc-placeholder">Memuat formulir…</div>

    <div v-else class="drc-form-layout" :class="{ 'drc-form-layout--modal': embedded }">
      <div class="drc-form-main flex flex-column gap-3">
        <section class="drc-card p-4">
          <h2 class="drc-form-section-title">1. Pelanggan</h2>
          <div class="drc-field mb-3">
            <label for="drc-order-customer">Pilih Pelanggan <span class="text-red-500">*</span></label>
            <Select
              input-id="drc-order-customer"
              v-model="form.customer_id"
              :options="customerOptions"
              option-label="label"
              option-value="id"
              filter
              placeholder="Cari pelanggan…"
              class="w-full"
              size="small"
              :disabled="isEdit"
              @filter="onCustomerFilter"
              @update:model-value="onCustomerChange"
            />
          </div>
          <div v-if="selectedCustomer" class="drc-order-customer-card flex gap-3 p-3 border-1 surface-border border-round">
            <Avatar
              :image="selectedCustomer.avatar_url || undefined"
              :label="selectedCustomer.avatar_url ? undefined : (selectedCustomer.name || '?').slice(0, 1)"
              shape="circle"
              size="large"
            />
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap align-items-center gap-2">
                <span class="font-bold">{{ selectedCustomer.name }}</span>
                <RefVerifiedMark v-if="selectedCustomer.verified" :verified="true" with-label />
              </div>
              <div class="text-sm text-color-secondary mt-1">
                {{ selectedCustomer.code }}
                <template v-if="selectedCustomer.company"> — {{ selectedCustomer.company }}</template>
              </div>
              <div class="flex flex-column gap-1 mt-2 text-sm text-color-secondary">
                <span class="inline-flex align-items-center gap-2"><i class="pi pi-map-marker" aria-hidden="true" />{{ customerLocation }}</span>
                <span class="inline-flex align-items-center gap-2"><i class="pi pi-envelope" aria-hidden="true" />{{ selectedCustomer.email || '—' }}</span>
                <span class="inline-flex align-items-center gap-2"><i class="pi pi-phone" aria-hidden="true" />{{ selectedCustomer.phone || '—' }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="drc-card p-4">
          <h2 class="drc-form-section-title">2. Informasi Pesanan</h2>
          <div class="drc-form-grid-3">
            <div class="drc-field">
              <label for="drc-ord-num">Nomor Pesanan</label>
              <InputText id="drc-ord-num" v-model="form.order_number" class="w-full" size="small" readonly />
            </div>
            <div class="drc-field">
              <label for="drc-ord-date">Tanggal <span class="text-red-500">*</span></label>
              <DatePicker
                input-id="drc-ord-date"
                v-model="form.order_date"
                date-format="dd M yy"
                show-icon
                class="w-full"
                size="small"
              />
            </div>
            <div class="drc-field">
              <label for="drc-ord-status">Status</label>
              <Select
                input-id="drc-ord-status"
                v-model="form.status"
                :options="statusOptions"
                option-label="label"
                option-value="value"
                class="w-full"
                size="small"
              >
                <template #value="{ value }">
                  <RefStatusTag v-if="value" :status="value" kind="order" />
                </template>
                <template #option="{ option }">
                  <RefStatusTag :status="option.value" kind="order" />
                </template>
              </Select>
            </div>
            <div class="drc-field">
              <label for="drc-ord-pay">Metode Bayar</label>
              <Select
                input-id="drc-ord-pay"
                v-model="form.payment_method"
                :options="paymentOptions"
                option-label="label"
                option-value="value"
                class="w-full"
                size="small"
              />
            </div>
            <div class="drc-field">
              <label for="drc-ord-total">Total Amount</label>
              <InputNumber
                input-id="drc-ord-total"
                v-model="form.total_amount"
                mode="currency"
                currency="IDR"
                locale="id-ID"
                :min-fraction-digits="0"
                class="w-full"
                size="small"
              />
            </div>
          </div>
        </section>

        <section class="drc-card p-4">
          <h2 class="drc-form-section-title">3. Pengiriman</h2>
          <div class="drc-form-grid-2">
            <div class="drc-field">
              <label for="drc-ship-country">Negara</label>
              <Select
                input-id="drc-ship-country"
                v-model="form.shipping_country"
                :options="countryOptions"
                editable
                class="w-full"
                size="small"
              />
            </div>
            <div class="drc-field">
              <label for="drc-ship-city">Kota</label>
              <Select
                input-id="drc-ship-city"
                v-model="form.shipping_city"
                :options="cityOptions"
                editable
                class="w-full"
                size="small"
              />
            </div>
            <div class="drc-field drc-field--full">
              <label for="drc-ship-addr">Alamat</label>
              <Textarea
                id="drc-ship-addr"
                v-model="form.shipping_address"
                rows="3"
                class="w-full"
                size="small"
                maxlength="255"
              />
              <div class="text-right text-sm text-color-secondary mt-1">{{ addressLen }} / 255</div>
            </div>
          </div>
        </section>

        <section class="drc-card p-4">
          <h2 class="drc-form-section-title">4. Catatan</h2>
          <div class="drc-field">
            <label for="drc-ord-notes">Catatan Pesanan</label>
            <Textarea id="drc-ord-notes" v-model="form.notes" rows="3" class="w-full" size="small" maxlength="500" />
            <div class="text-right text-sm text-color-secondary mt-1">{{ notesLen }} / 500</div>
          </div>
        </section>
      </div>

      <aside class="drc-form-side flex flex-column gap-3">
        <div class="drc-card p-4">
          <h3 class="drc-section-title inline-flex align-items-center gap-2">
            <i class="pi pi-file" aria-hidden="true" /> Ringkasan
          </h3>
          <dl class="drc-summary-list">
            <div>
              <dt>Rating pelanggan</dt>
              <dd><RefStarRating :model-value="selectedCustomer?.rating" /></dd>
            </div>
            <div>
              <dt>Verifikasi</dt>
              <dd>
                <RefVerifiedMark :verified="!!selectedCustomer?.verified" with-label />
              </dd>
            </div>
            <div>
              <dt>Pesanan terakhir</dt>
              <dd>{{ selectedCustomer?.last_order_date ? formatDate(selectedCustomer.last_order_date, 'DM3Y') : '—' }}</dd>
            </div>
            <div>
              <dt>Jumlah pesanan</dt>
              <dd>{{ selectedCustomer?.order_count ?? 0 }}</dd>
            </div>
            <div>
              <dt>Metode bayar favorit</dt>
              <dd>{{ selectedCustomer?.preferred_payment ? paymentMethodLabel(selectedCustomer.preferred_payment) : '—' }}</dd>
            </div>
          </dl>
          <div class="drc-estimate-box mt-3">
            <div class="text-sm text-color-secondary">Estimasi total</div>
            <div class="text-2xl font-bold">{{ formatCurrency(form.total_amount ?? 0) }}</div>
          </div>
        </div>

        <div v-if="!embedded" class="drc-card p-4 drc-help-card">
          <h3 class="drc-section-title inline-flex align-items-center gap-2">
            <i class="pi pi-lightbulb" aria-hidden="true" /> Tips
          </h3>
          <ul class="drc-help-list m-0 pl-0 list-none flex flex-column gap-2 text-sm">
            <li v-for="(h, i) in helpChecks" :key="i" class="flex gap-2 align-items-start">
              <i
                class="pi mt-1"
                :class="{
                  'pi-check-circle text-green-500': h.ok,
                  'pi-exclamation-triangle text-orange-500': h.warn,
                  'pi-info-circle text-primary': h.info,
                  'pi-circle text-color-secondary': !h.ok && !h.warn && !h.info,
                }"
                aria-hidden="true"
              />
              <span>{{ h.text }}</span>
            </li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</template>
