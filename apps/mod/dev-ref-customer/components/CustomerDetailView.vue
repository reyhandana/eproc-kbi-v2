<script setup>
/**
 * Customer Detail — layar full main-container (Kembali, tabs, sidebar).
 */
import { computed, ref, watch } from 'vue';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Paginator from 'primevue/paginator';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import {
  paymentMethodLabel,
  unwrapList,
} from '../helpers.ts';
import RefCustomerMetricRow from './RefCustomerMetricRow.vue';
import CustomerFormView from './CustomerFormView.vue';
import OrderFormView from './OrderFormView.vue';
import RefHighlightText from './RefHighlightText.vue';
import RefStarRating from './RefStarRating.vue';
import RefStatusTag from './RefStatusTag.vue';
import RefVerifiedMark from './RefVerifiedMark.vue';

const props = defineProps({
  /** Detail dari customer.get. */
  customer: { type: Object, default: null },
  canUpdate: { type: Boolean, default: false },
  canInsertOrder: { type: Boolean, default: false },
  formatCurrency: { type: Function, required: true },
  formatDate: { type: Function, required: true },
});

const emit = defineEmits(['back', 'deleted', 'updated']);

/** ID modul dispatcher. */
const MODULE_ID = 'dev-ref-customer';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();

/** Tab aktif: overview | orders | notes. */
const activeTab = ref('overview');
/** Loading daftar order. */
const ordersLoading = ref(false);
/** Baris order halaman ini. */
const orderRows = ref([]);
/** Total order. */
const orderTotal = ref(0);
/** Halaman order 1-based. */
const orderPage = ref(1);
/** Limit order. */
const orderLimit = ref(10);
/** Offset paginator order. */
const orderFirst = ref(0);
/** Keyword input order. */
const orderKeyword = ref('');
/** Keyword diterapkan. */
const appliedOrderKeyword = ref('');
/** Filter status order. */
const filterOrderStatus = ref(null);
/** Filter payment. */
const filterPayment = ref(null);
/** Rentang tanggal [from, to] Date. */
const dateRange = ref(null);

/** Menu header (⋯). */
const headerMenuRef = ref(null);
/** Menu aksi baris order. */
const orderMenuRef = ref(null);
/** Item menu header. */
const headerMenuItems = computed(() => {
  const items = [];
  if (props.canUpdate) {
    items.push({ label: 'Ubah Pelanggan', icon: 'pi pi-pencil', command: () => openEditModal() });
  }
  if (props.canInsertOrder) {
    items.push({ label: 'Tambah Pesanan', icon: 'pi pi-plus', command: () => openOrderCreateModal() });
  }
  if (can('customer_delete') && props.customer?.id) {
    if (items.length) items.push({ separator: true });
    items.push({
      label: 'Hapus Pelanggan',
      icon: 'pi pi-trash',
      class: 'text-red-500',
      command: () => openDeleteModal(),
    });
  }
  return items;
});
/** Item menu baris order. */
const orderMenuItems = ref([]);
/** Order dipilih untuk dialog view. */
const viewOrder = ref(null);
/** Dialog detail order. */
const showOrderDialog = ref(false);
/** Dialog konfirmasi hapus pelanggan. */
const showDeleteModal = ref(false);
/** Loading tombol hapus. */
const deleteSaving = ref(false);
/** Dialog form edit pelanggan. */
const showFormModal = ref(false);
/** ID pelanggan di modal edit. */
const formModalCustomerId = ref(null);
/** Key remount form di modal. */
const formModalKey = ref(0);
/** Ref form di dalam modal. */
const formModalRef = ref(null);
/** Loading tombol simpan footer modal. */
const formModalSaving = ref(false);
/** Dialog sukses setelah simpan. */
const showSuccessModal = ref(false);
/** Ringkasan data yang baru disimpan. */
const successInfo = ref(null);
/** Dialog form create/edit order. */
const showOrderFormModal = ref(false);
/** Mode form order: create | edit. */
const orderFormMode = ref('create');
/** Customer id untuk create order. */
const orderFormCustomerId = ref(null);
/** Order id untuk edit (null = create). */
const orderFormOrderId = ref(null);
/** Key remount form order. */
const orderFormKey = ref(0);
/** Ref form order. */
const orderFormRef = ref(null);
/** Loading simpan order. */
const orderFormSaving = ref(false);

/** Opsi status order (label mockup). */
const orderStatusOptions = [
  { label: 'All Status', value: null },
  { label: 'COMPLETED', value: 'COMPLETED' },
  { label: 'SHIPPED', value: 'SHIPPED' },
  { label: 'PENDING', value: 'PENDING' },
  { label: 'PROCESSING', value: 'PROCESSING' },
  { label: 'CANCELLED', value: 'CANCELLED' },
  { label: 'RETURNED', value: 'RETURNED' },
];

/** Opsi metode pembayaran. */
const paymentOptions = [
  { label: 'All Payment Methods', value: null },
  { label: 'BANK TRANSFER', value: 'TRANSFER' },
  { label: 'CREDIT CARD', value: 'CREDIT_CARD' },
  { label: 'E-WALLET', value: 'EWALLET' },
  { label: 'CASH', value: 'COD' },
  { label: 'QRIS', value: 'QRIS' },
];

/** Opsi baris per halaman. */
const rowsPerPageOptions = [10, 25, 50];

/** Lokasi teks. */
const locationText = computed(() => {
  const c = props.customer;
  if (!c) return '—';
  const city = String(c.city ?? '').trim();
  const country = String(c.country ?? '').trim();
  if (country && city) return `${city}, ${country}`;
  return country || city || '—';
});

/** Inisial avatar (1–2 huruf). */
const avatarInitial = computed(() => {
  const name = String(props.customer?.name ?? '').trim();
  if (!name) return '?';
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
});

/** Cuplikan catatan untuk tab Profil. */
const notesPreview = computed(() => {
  const raw = String(props.customer?.notes ?? '').trim();
  if (!raw) return '';
  if (raw.length <= 120) return raw;
  return `${raw.slice(0, 117)}…`;
});

/** Jumlah pesanan untuk badge tab. */
const orderCountLabel = computed(() => {
  const n = Number(props.customer?.order_count ?? props.customer?.total_orders ?? orderTotal.value ?? 0);
  return Number.isFinite(n) ? n : 0;
});

/** Format YYYY-MM-DD dari Date. */
function toYmd(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Muat order pelanggan. */
async function loadOrders() {
  const customerId = props.customer?.id;
  if (!customerId) {
    orderRows.value = [];
    orderTotal.value = 0;
    return;
  }
  ordersLoading.value = true;
  try {
    const range = Array.isArray(dateRange.value) ? dateRange.value : [];
    const res = await module(MODULE_ID, 'order', 'list', {
      customer_id: customerId,
      page: orderPage.value,
      limit: orderLimit.value,
      keyword: appliedOrderKeyword.value,
      status: filterOrderStatus.value ?? '',
      payment_method: filterPayment.value ?? '',
      date_from: range[0] ? toYmd(range[0]) : '',
      date_to: range[1] ? toYmd(range[1]) : '',
    });
    orderRows.value = unwrapList(res.result);
    orderTotal.value = Number(res.total ?? 0);
  } catch (e) {
    orderRows.value = [];
    orderTotal.value = 0;
    toast.error(formatUserFacingError(e));
  } finally {
    ordersLoading.value = false;
  }
}

/** Reset & muat order saat ganti pelanggan / tab Orders. */
function resetAndLoadOrders() {
  orderPage.value = 1;
  orderFirst.value = 0;
  void loadOrders();
}

/** Cari order (Enter). */
function applyOrderSearch() {
  appliedOrderKeyword.value = orderKeyword.value.trim();
  resetAndLoadOrders();
}

/** Filter order berubah. */
function onOrderFilterChange() {
  resetAndLoadOrders();
}

/** Paginator order. */
function onOrderPage(event) {
  orderFirst.value = event.first;
  orderLimit.value = event.rows;
  orderPage.value = Math.floor(event.first / event.rows) + 1;
  void loadOrders();
}

/** Tombol nomor halaman. */
function pageButtons(currentZeroBased, pageCount) {
  if (pageCount <= 0) return [];
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const current = currentZeroBased + 1;
  const set = new Set([1, pageCount, current - 1, current, current + 1]);
  const nums = [...set].filter((n) => n >= 1 && n <= pageCount).sort((a, b) => a - b);
  const out = [];
  let prev = 0;
  for (const n of nums) {
    if (prev && n - prev > 1) out.push(null);
    out.push(n);
    prev = n;
  }
  return out;
}

/** Tujuan pengiriman. */
function shippingText(row) {
  const city = String(row?.shipping_city ?? '').trim();
  const country = String(row?.shipping_country ?? '').trim();
  if (city && country) return `${city}, ${country}`;
  return city || country || '—';
}

/** Escape CSV. */
function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Export CSV order halaman ini. */
function handleExportOrders() {
  if (orderRows.value.length === 0) {
    toast.info('Tidak ada data untuk diekspor.');
    return;
  }
  const headers = [
    'order_number',
    'order_date',
    'total_amount',
    'status',
    'payment_method',
    'shipping_city',
    'shipping_country',
    'notes',
  ];
  const lines = [headers.join(',')];
  for (const r of orderRows.value) {
    lines.push(headers.map((h) => csvEscape(r[h])).join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `orders-${props.customer?.code || 'customer'}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success('Export CSV siap diunduh.');
}

/** Buka dialog detail order. */
function openOrderView(row) {
  viewOrder.value = row;
  showOrderDialog.value = true;
}

/** Menu aksi baris order. */
function openOrderMenu(event, row) {
  const items = [
    { label: 'Lihat', icon: 'pi pi-eye', command: () => openOrderView(row) },
  ];
  if (can('order_update')) {
    items.push({ label: 'Ubah', icon: 'pi pi-pencil', command: () => openOrderEditModal(row) });
  }
  orderMenuItems.value = items;
  orderMenuRef.value?.toggle(event);
}

/** Buka modal tambah pesanan. */
function openOrderCreateModal() {
  const cid = Number(props.customer?.id);
  if (!cid) return;
  orderFormMode.value = 'create';
  orderFormCustomerId.value = cid;
  orderFormOrderId.value = null;
  orderFormKey.value += 1;
  showOrderFormModal.value = true;
}

/** Buka modal ubah pesanan. */
function openOrderEditModal(row) {
  const oid = Number(row?.id);
  if (!oid) return;
  orderFormMode.value = 'edit';
  orderFormCustomerId.value = Number(row.customer_id || props.customer?.id) || null;
  orderFormOrderId.value = oid;
  orderFormKey.value += 1;
  showOrderFormModal.value = true;
}

/** Tutup modal form order. */
function closeOrderFormModal() {
  showOrderFormModal.value = false;
  orderFormOrderId.value = null;
}

/** Simpan draft order (create saja). */
function saveOrderDraft() {
  if (orderFormMode.value !== 'create') return;
  orderFormRef.value?.saveDraft?.();
}

/** Simpan order dari footer modal. */
async function saveOrderForm() {
  orderFormSaving.value = true;
  try {
    await orderFormRef.value?.handleSave?.();
  } finally {
    orderFormSaving.value = false;
  }
}

/** Setelah simpan order: tutup modal, refresh list + detail. */
async function onOrderFormSaved() {
  showOrderFormModal.value = false;
  orderFormOrderId.value = null;
  emit('updated');
  activeTab.value = 'orders';
  orderPage.value = 1;
  orderFirst.value = 0;
  await loadOrders();
}

/** Judul modal form order. */
const orderFormTitle = computed(() => (
  orderFormMode.value === 'edit' ? 'Ubah Pesanan' : 'Tambah Pesanan'
));

/** Subjudul modal form order. */
const orderFormSubtitle = computed(() => (
  orderFormMode.value === 'edit'
    ? 'Perbarui data pesanan yang dipilih'
    : 'Lengkapi formulir untuk menambahkan pesanan'
));

/** Label tombol simpan order. */
const orderFormSaveLabel = computed(() => (
  orderFormMode.value === 'edit' ? 'Perbarui Pesanan' : 'Simpan Pesanan'
));

/** Buka modal konfirmasi hapus. */
function openDeleteModal() {
  if (!props.customer?.id) return;
  showDeleteModal.value = true;
}

/** Tutup modal hapus. */
function closeDeleteModal() {
  if (deleteSaving.value) return;
  showDeleteModal.value = false;
}

/** Hapus pelanggan dari modal konfirmasi. */
async function confirmDeleteCustomer() {
  const c = props.customer;
  if (!c?.id) return;
  deleteSaving.value = true;
  try {
    await module(MODULE_ID, 'customer', 'delete', { id: c.id });
    showDeleteModal.value = false;
    toast.success('Pelanggan berhasil dihapus.');
    emit('deleted');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    deleteSaving.value = false;
  }
}

/** Buka modal ubah pelanggan. */
function openEditModal() {
  const targetId = Number(props.customer?.id);
  if (!targetId) return;
  formModalCustomerId.value = targetId;
  formModalKey.value += 1;
  showFormModal.value = true;
}

/** Tutup modal form edit. */
function closeFormModal() {
  showFormModal.value = false;
  formModalCustomerId.value = null;
}

/** Simpan pelanggan dari footer modal. */
async function saveFormCustomer() {
  formModalSaving.value = true;
  try {
    await formModalRef.value?.handleSave?.();
  } finally {
    formModalSaving.value = false;
  }
}

/** Setelah simpan sukses: tutup form, modal sukses, refresh detail. */
function onFormSaved(payload) {
  /** ID + label dari form (atau angka legacy). */
  const info = payload && typeof payload === 'object'
    ? payload
    : { id: payload, name: '', code: '' };
  successInfo.value = {
    id: Number(info.id) || formModalCustomerId.value || null,
    name: info.name || props.customer?.name || '',
    code: info.code || props.customer?.code || '',
  };
  showFormModal.value = false;
  formModalCustomerId.value = null;
  showSuccessModal.value = true;
  emit('updated');
}

/** Tutup modal sukses. */
function closeSuccessModal() {
  showSuccessModal.value = false;
  successInfo.value = null;
}

watch(
  () => props.customer?.id,
  (id) => {
    orderKeyword.value = '';
    appliedOrderKeyword.value = '';
    filterOrderStatus.value = null;
    filterPayment.value = null;
    dateRange.value = null;
    if (id) {
      if (activeTab.value === 'orders') resetAndLoadOrders();
    } else {
      orderRows.value = [];
      orderTotal.value = 0;
    }
  },
  { immediate: true },
);

watch(activeTab, (tab) => {
  if (tab === 'orders' && props.customer?.id) {
    void loadOrders();
  }
});
</script>

<template>
  <div class="drc-list-root">
    <div class="drc-shell">
      <header class="drc-shell-header drc-detail-shell-header">
        <div class="drc-shell-header-text min-w-0">
          <div class="drc-detail-topbar">
            <div class="drc-detail-topbar-left">
              <Button
                label="Kembali"
                icon="pi pi-arrow-left"
                severity="secondary"
                outlined
                size="small"
                class="drc-detail-back"
                aria-label="Kembali ke daftar pelanggan"
                @click="emit('back')"
              />
              <nav class="drc-detail-breadcrumb" aria-label="Breadcrumb">
                <button type="button" class="drc-crumb-link" @click="emit('back')">Pelanggan</button>
                <span class="drc-detail-breadcrumb-sep" aria-hidden="true">/</span>
                <span class="drc-detail-breadcrumb-current">{{ customer?.name || 'Detail' }}</span>
              </nav>
            </div>
          </div>
        </div>
        <div class="drc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button
            v-if="canUpdate"
            label="Ubah"
            icon="pi pi-pencil"
            severity="secondary"
            outlined
            size="small"
            @click="openEditModal"
          />
          <Button
            v-if="canInsertOrder"
            label="Tambah Pesanan"
            icon="pi pi-plus"
            size="small"
            @click="openOrderCreateModal"
          />
          <Button
            v-if="headerMenuItems.length"
            icon="pi pi-ellipsis-h"
            severity="secondary"
            outlined
            size="small"
            aria-label="Aksi lainnya"
            @click="headerMenuRef?.toggle($event)"
          />
        </div>
      </header>

      <div class="drc-shell-body drc-shell-body--scroll">
        <div v-if="!customer" class="drc-card p-4 text-color-secondary">
          Data pelanggan tidak ditemukan.
        </div>

        <div v-else class="drc-detail-body">
          <div class="drc-detail-main min-w-0">
            <!-- Hero identitas -->
            <section class="drc-card drc-detail-hero" aria-label="Profil pelanggan">
              <div class="drc-detail-hero-main">
                <Avatar
                  :image="customer.avatar_url || undefined"
                  :label="customer.avatar_url ? undefined : avatarInitial"
                  shape="circle"
                  size="xlarge"
                  class="drc-detail-hero-avatar"
                />
                <div class="drc-detail-hero-text min-w-0">
                  <div class="drc-detail-hero-title-row">
                    <h1 class="drc-detail-hero-name">{{ customer.name }}</h1>
                    <RefStarRating :model-value="customer.rating" show-value />
                  </div>
                  <div class="drc-detail-hero-meta">
                    <span class="drc-detail-hero-code">{{ customer.code || '—' }}</span>
                    <RefStatusTag :status="customer.status" kind="customer" />
                    <RefVerifiedMark :verified="!!customer.verified" with-label />
                  </div>
                  <p v-if="customer.company" class="drc-detail-hero-company">
                    <i class="pi pi-building" aria-hidden="true" />
                    {{ customer.company }}
                  </p>
                </div>
              </div>
              <div class="drc-detail-hero-metrics">
                <RefCustomerMetricRow
                  :customer="customer"
                  :format-currency="formatCurrency"
                  :format-date="formatDate"
                />
              </div>
            </section>

            <Tabs v-model:value="activeTab" class="drc-detail-tabs">
              <TabList>
                <Tab value="overview">
                  <span class="drc-tab-item">
                    <i class="pi pi-id-card" aria-hidden="true" />
                    Profil
                  </span>
                </Tab>
                <Tab value="orders">
                  <span class="drc-tab-item">
                    <i class="pi pi-shopping-bag" aria-hidden="true" />
                    Pesanan
                    <span class="drc-tab-count">{{ orderCountLabel }}</span>
                  </span>
                </Tab>
                <Tab value="notes">
                  <span class="drc-tab-item">
                    <i class="pi pi-file" aria-hidden="true" />
                    Catatan
                  </span>
                </Tab>
              </TabList>
              <TabPanels>
                <TabPanel value="overview">
                  <div class="drc-card drc-detail-panel">
                    <div class="drc-detail-panel-body drc-detail-panel-body--profil">
                      <div class="drc-profile-grid drc-profile-grid--profil">
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Email</span>
                          <a
                            v-if="customer.email"
                            class="drc-profile-value drc-link"
                            :href="`mailto:${customer.email}`"
                          >{{ customer.email }}</a>
                          <span v-else class="drc-profile-value">—</span>
                        </div>
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Telepon</span>
                          <a
                            v-if="customer.phone"
                            class="drc-profile-value drc-link"
                            :href="`tel:${customer.phone}`"
                          >{{ customer.phone }}</a>
                          <span v-else class="drc-profile-value">—</span>
                        </div>
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Lokasi</span>
                          <span class="drc-profile-value">{{ locationText }}</span>
                        </div>
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Perwakilan / PIC</span>
                          <span class="drc-profile-value">{{ customer.representative || '—' }}</span>
                        </div>
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Perusahaan</span>
                          <span class="drc-profile-value">{{ customer.company || '—' }}</span>
                        </div>
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Tanggal ditambahkan</span>
                          <span class="drc-profile-value">{{ customer.date_added ? formatDate(customer.date_added) : '—' }}</span>
                        </div>
                        <div class="drc-profile-field">
                          <span class="drc-profile-label">Pesanan terakhir</span>
                          <span class="drc-profile-value">{{ customer.last_order_date ? formatDate(customer.last_order_date) : '—' }}</span>
                        </div>
                      </div>

                      <div class="drc-detail-notes-row">
                        <div class="drc-detail-section-head drc-detail-section-head--tight">
                          <h2 class="drc-detail-section-title m-0">
                            <i class="pi pi-file" aria-hidden="true" /> Catatan
                          </h2>
                          <button
                            v-if="customer.notes"
                            type="button"
                            class="drc-detail-section-link"
                            @click="activeTab = 'notes'"
                          >
                            Lihat lengkap
                            <i class="pi pi-arrow-right" aria-hidden="true" />
                          </button>
                        </div>
                        <p v-if="notesPreview" class="drc-detail-notes-preview">{{ notesPreview }}</p>
                        <p v-else class="drc-detail-empty-inline">Belum ada catatan.</p>
                      </div>
                    </div>
                  </div>
                </TabPanel>

                <TabPanel value="orders">
                  <div class="drc-card drc-detail-panel">
                    <div class="drc-detail-panel-head">
                      <div>
                        <div class="font-semibold">Riwayat Pesanan</div>
                        <p class="drc-detail-panel-desc m-0">
                          {{ orderTotal.toLocaleString('id-ID') }} pesanan tercatat
                        </p>
                      </div>
                      <Button
                        v-if="canInsertOrder"
                        label="Tambah"
                        icon="pi pi-plus"
                        size="small"
                        @click="openOrderCreateModal"
                      />
                    </div>
                    <div class="drc-detail-panel-body flex flex-column gap-3">
                      <div class="drc-toolbar flex flex-wrap align-items-center gap-2">
                        <IconField class="drc-toolbar-search">
                          <InputIcon class="pi pi-search" />
                          <InputText
                            v-model="orderKeyword"
                            placeholder="Cari nomor / catatan pesanan…"
                            class="w-full"
                            size="small"
                            @keydown.enter="applyOrderSearch"
                          />
                        </IconField>
                        <Select
                          v-model="filterOrderStatus"
                          :options="orderStatusOptions"
                          option-label="label"
                          option-value="value"
                          placeholder="Semua status"
                          class="drc-toolbar-select"
                          size="small"
                          @update:model-value="onOrderFilterChange"
                        />
                        <Select
                          v-model="filterPayment"
                          :options="paymentOptions"
                          option-label="label"
                          option-value="value"
                          placeholder="Metode bayar"
                          class="drc-toolbar-select"
                          style="min-width: 10rem"
                          size="small"
                          @update:model-value="onOrderFilterChange"
                        />
                        <DatePicker
                          v-model="dateRange"
                          selection-mode="range"
                          date-format="dd M yy"
                          placeholder="Rentang tanggal"
                          show-icon
                          hide-on-range-selection
                          class="drc-date-range"
                          size="small"
                          @update:model-value="onOrderFilterChange"
                        />
                        <Button
                          label="Ekspor"
                          icon="pi pi-download"
                          severity="secondary"
                          outlined
                          size="small"
                          class="ml-auto"
                          @click="handleExportOrders"
                        />
                      </div>

                      <DataTable
                        :value="orderRows"
                        :loading="ordersLoading"
                        data-key="id"
                        striped-rows
                        class="drc-table"
                        size="small"
                      >
                        <Column header="No. Pesanan" style="min-width: 9rem">
                          <template #body="{ data }">
                            <button
                              type="button"
                              class="drc-link-btn"
                              @click="openOrderView(data)"
                            >
                              <RefHighlightText :text="data.order_number" :keyword="appliedOrderKeyword" />
                            </button>
                          </template>
                        </Column>
                        <Column header="Tanggal" style="min-width: 8rem">
                          <template #body="{ data }">
                            {{ data.order_date ? formatDate(data.order_date) : '—' }}
                          </template>
                        </Column>
                        <Column header="Total" style="min-width: 8rem">
                          <template #body="{ data }">
                            {{ formatCurrency(data.total_amount ?? 0) }}
                          </template>
                        </Column>
                        <Column header="Status" style="min-width: 7rem">
                          <template #body="{ data }">
                            <RefStatusTag :status="data.status" kind="order" />
                          </template>
                        </Column>
                        <Column header="Pembayaran" style="min-width: 9rem">
                          <template #body="{ data }">
                            {{ paymentMethodLabel(data.payment_method) }}
                          </template>
                        </Column>
                        <Column header="Pengiriman" style="min-width: 10rem">
                          <template #body="{ data }">
                            {{ shippingText(data) }}
                          </template>
                        </Column>
                        <Column header="" style="width: 5.5rem">
                          <template #body="{ data }">
                            <div class="flex align-items-center gap-1">
                              <Button
                                icon="pi pi-eye"
                                text
                                rounded
                                severity="secondary"
                                size="small"
                                aria-label="Lihat pesanan"
                                @click="openOrderView(data)"
                              />
                              <Button
                                v-if="can('order_update')"
                                icon="pi pi-pencil"
                                text
                                rounded
                                severity="secondary"
                                size="small"
                                aria-label="Ubah pesanan"
                                @click="openOrderEditModal(data)"
                              />
                              <Button
                                icon="pi pi-ellipsis-v"
                                text
                                rounded
                                severity="secondary"
                                size="small"
                                aria-label="Aksi pesanan"
                                @click="openOrderMenu($event, data)"
                              />
                            </div>
                          </template>
                        </Column>
                        <template #empty>
                          <div class="drc-detail-empty">
                            <i class="pi pi-shopping-bag" aria-hidden="true" />
                            <p class="drc-detail-empty-title">Belum ada pesanan</p>
                            <p class="drc-detail-empty-desc">Pesanan pelanggan akan muncul di sini.</p>
                            <Button
                              v-if="canInsertOrder"
                              label="Tambah Pesanan"
                              icon="pi pi-plus"
                              size="small"
                              class="mt-2"
                              @click="openOrderCreateModal"
                            />
                          </div>
                        </template>
                      </DataTable>

                      <div class="drc-table-footer pt-2">
                        <Paginator
                          :rows="orderLimit"
                          :first="orderFirst"
                          :total-records="orderTotal"
                          :rows-per-page-options="rowsPerPageOptions"
                          @page="onOrderPage"
                        >
                          <template #container="{
                            first: f,
                            last,
                            page: p,
                            pageCount,
                            rows,
                            totalRecords,
                            prevPageCallback,
                            nextPageCallback,
                            rowChangeCallback,
                            changePageCallback,
                          }">
                            <div class="flex flex-column sm:flex-row flex-wrap align-items-center justify-content-between gap-3 w-full">
                              <span class="text-sm text-color-secondary">
                                <template v-if="totalRecords === 0">Menampilkan 0 pesanan</template>
                                <template v-else>
                                  Menampilkan {{ f }}–{{ last }} dari {{ Number(totalRecords).toLocaleString('id-ID') }} pesanan
                                </template>
                              </span>
                              <div class="flex flex-wrap align-items-center gap-2">
                                <Select
                                  :model-value="rows"
                                  :options="rowsPerPageOptions.map((n) => ({ label: `${n} / halaman`, value: n }))"
                                  option-label="label"
                                  option-value="value"
                                  class="drc-rows-select"
                                  size="small"
                                  @update:model-value="rowChangeCallback"
                                />
                                <div class="flex align-items-center gap-1" role="navigation" aria-label="Halaman pesanan">
                                  <Button
                                    icon="pi pi-angle-left"
                                    text
                                    rounded
                                    size="small"
                                    :disabled="p <= 0 || pageCount <= 1"
                                    aria-label="Halaman sebelumnya"
                                    @click="prevPageCallback()"
                                  />
                                  <template v-for="(pItem, idx) in pageButtons(p, pageCount)" :key="'op-' + idx + '-' + (pItem ?? 'e')">
                                    <span v-if="pItem === null" class="px-1 text-color-secondary" aria-hidden="true">…</span>
                                    <Button
                                      v-else
                                      :label="String(pItem)"
                                      size="small"
                                      class="drc-page-btn"
                                      :severity="p === pItem - 1 ? 'primary' : 'secondary'"
                                      :outlined="p !== pItem - 1"
                                      @click="changePageCallback(pItem - 1)"
                                    />
                                  </template>
                                  <Button
                                    icon="pi pi-angle-right"
                                    text
                                    rounded
                                    size="small"
                                    :disabled="p >= pageCount - 1 || pageCount <= 1"
                                    aria-label="Halaman berikutnya"
                                    @click="nextPageCallback()"
                                  />
                                </div>
                              </div>
                            </div>
                          </template>
                        </Paginator>
                      </div>
                    </div>
                  </div>
                </TabPanel>

                <TabPanel value="notes">
                  <div class="drc-card drc-detail-panel">
                    <div class="drc-detail-panel-head">
                      <div>
                        <div class="font-semibold">Catatan Pelanggan</div>
                        <p class="drc-detail-panel-desc m-0">Informasi tambahan untuk tim internal</p>
                      </div>
                      <Button
                        v-if="canUpdate"
                        label="Ubah"
                        icon="pi pi-pencil"
                        severity="secondary"
                        outlined
                        size="small"
                        @click="openEditModal"
                      />
                    </div>
                    <div class="drc-detail-panel-body">
                      <div v-if="customer.notes" class="drc-detail-notes-full">
                        {{ customer.notes }}
                      </div>
                      <div v-else class="drc-detail-empty">
                        <i class="pi pi-file" aria-hidden="true" />
                        <p class="drc-detail-empty-title">Belum ada catatan</p>
                        <p class="drc-detail-empty-desc">Tambahkan catatan lewat ubah data pelanggan.</p>
                      </div>
                    </div>
                  </div>
                </TabPanel>
              </TabPanels>
            </Tabs>
          </div>

          <!-- Sidebar ringkas -->
          <aside class="drc-detail-side">
            <div class="drc-card drc-detail-info-card">
              <h2 class="drc-detail-info-title">Ringkasan</h2>
              <dl class="drc-detail-info-list">
                <div class="drc-detail-info-row">
                  <dt>Kode</dt>
                  <dd class="drc-mono">{{ customer.code || '—' }}</dd>
                </div>
                <div class="drc-detail-info-row">
                  <dt>Status</dt>
                  <dd><RefStatusTag :status="customer.status" kind="customer" /></dd>
                </div>
                <div class="drc-detail-info-row">
                  <dt>Verifikasi</dt>
                  <dd><RefVerifiedMark :verified="!!customer.verified" with-label /></dd>
                </div>
                <div class="drc-detail-info-row">
                  <dt>Total belanja</dt>
                  <dd>{{ formatCurrency(customer.total_spent_orders ?? customer.total_spent ?? 0) }}</dd>
                </div>
                <div class="drc-detail-info-row">
                  <dt>Pesanan</dt>
                  <dd>{{ Number(customer.order_count ?? customer.total_orders ?? 0).toLocaleString('id-ID') }}</dd>
                </div>
                <div class="drc-detail-info-row">
                  <dt>Ditambahkan</dt>
                  <dd>{{ customer.date_added ? formatDate(customer.date_added) : '—' }}</dd>
                </div>
              </dl>

              <div class="drc-detail-side-contacts">
                <a
                  v-if="customer.email"
                  class="drc-detail-side-contact"
                  :href="`mailto:${customer.email}`"
                >
                  <i class="pi pi-envelope" aria-hidden="true" />
                  <span class="truncate">{{ customer.email }}</span>
                </a>
                <a
                  v-if="customer.phone"
                  class="drc-detail-side-contact"
                  :href="`tel:${customer.phone}`"
                >
                  <i class="pi pi-phone" aria-hidden="true" />
                  <span>{{ customer.phone }}</span>
                </a>
                <div v-if="locationText !== '—'" class="drc-detail-side-contact drc-detail-side-contact--static">
                  <i class="pi pi-map-marker" aria-hidden="true" />
                  <span>{{ locationText }}</span>
                </div>
              </div>

              <button
                type="button"
                class="drc-detail-info-link"
                @click="activeTab = 'orders'"
              >
                Lihat pesanan
                <i class="pi pi-arrow-right" aria-hidden="true" />
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>

    <Menu ref="headerMenuRef" :model="headerMenuItems" popup />
    <Menu ref="orderMenuRef" :model="orderMenuItems" popup />

    <AppModalDialog
      v-model:visible="showOrderFormModal"
      variant="primary"
      :icon="orderFormMode === 'edit' ? 'pi pi-pencil' : 'pi pi-shopping-bag'"
      :title="orderFormTitle"
      :subtitle="orderFormSubtitle"
      size="form"
      maximizable
      @hide="closeOrderFormModal"
    >
      <div class="module-dev-ref-customer fw-dialog-host">
        <OrderFormView
          :key="orderFormKey"
          ref="orderFormRef"
          :customer-id="orderFormCustomerId"
          :order-id="orderFormOrderId"
          embedded
          @cancel="closeOrderFormModal"
          @saved="onOrderFormSaved"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="closeOrderFormModal" />
        <Button
          v-if="orderFormMode === 'create'"
          label="Simpan Draft"
          icon="pi pi-save"
          severity="secondary"
          text
          size="small"
          @click="saveOrderDraft"
        />
        <Button
          :label="orderFormSaveLabel"
          :icon="orderFormMode === 'edit' ? 'pi pi-check' : 'pi pi-save'"
          size="small"
          :loading="orderFormSaving"
          @click="saveOrderForm"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showFormModal"
      variant="primary"
      icon="pi pi-user-edit"
      title="Ubah Data Pelanggan"
      subtitle="Perbarui data pelanggan yang dipilih"
      size="form"
      maximizable
      @hide="closeFormModal"
    >
      <div class="module-dev-ref-customer fw-dialog-host">
        <CustomerFormView
          :key="formModalKey"
          ref="formModalRef"
          :customer-id="formModalCustomerId"
          embedded
          @cancel="closeFormModal"
          @saved="onFormSaved"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="closeFormModal" />
        <Button
          label="Perbarui Data"
          icon="pi pi-check"
          size="small"
          :loading="formModalSaving"
          @click="saveFormCustomer"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showSuccessModal"
      variant="success"
      icon="pi pi-check"
      title="Berhasil!"
      subtitle="Operasi telah diselesaikan dengan sukses"
      size="sm"
      @hide="closeSuccessModal"
    >
      <div class="fw-modal-status">
        <span class="fw-modal-status__glyph" aria-hidden="true">
          <i class="pi pi-check" />
        </span>
        <p class="fw-modal-status__title">Data berhasil diperbarui</p>
        <p class="fw-modal-status__text">
          Perubahan pelanggan sudah tersimpan dan tampil di halaman detail.
        </p>
        <div v-if="successInfo?.code || successInfo?.name" class="fw-modal-info-box">
          <i class="pi pi-id-card fw-modal-info-box__icon" aria-hidden="true" />
          <div class="min-w-0">
            <div class="fw-modal-info-box__label">Data pelanggan</div>
            <div class="fw-modal-info-box__value">{{ successInfo?.name || '—' }}</div>
            <div v-if="successInfo?.code" class="fw-modal-info-box__meta">
              Kode: {{ successInfo.code }}
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <Button
          label="Tutup"
          icon="pi pi-check"
          severity="success"
          size="small"
          @click="closeSuccessModal"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showOrderDialog"
      variant="info"
      icon="pi pi-shopping-bag"
      title="Detail Pesanan"
      subtitle="Informasi ringkas pesanan pelanggan"
      width="min(32rem, 96vw)"
    >
      <div v-if="viewOrder" class="flex flex-column gap-3">
        <div class="flex justify-content-between align-items-center gap-2">
          <span class="font-bold text-lg">{{ viewOrder.order_number }}</span>
          <RefStatusTag :status="viewOrder.status" kind="order" />
        </div>
        <div class="drc-profile-grid">
          <div class="drc-profile-field">
            <span class="drc-profile-label">Tanggal Pesanan</span>
            <span class="drc-profile-value">{{ viewOrder.order_date ? formatDate(viewOrder.order_date) : '—' }}</span>
          </div>
          <div class="drc-profile-field">
            <span class="drc-profile-label">Total</span>
            <span class="drc-profile-value">{{ formatCurrency(viewOrder.total_amount ?? 0) }}</span>
          </div>
          <div class="drc-profile-field">
            <span class="drc-profile-label">Pembayaran</span>
            <span class="drc-profile-value">{{ paymentMethodLabel(viewOrder.payment_method) }}</span>
          </div>
          <div class="drc-profile-field">
            <span class="drc-profile-label">Pengiriman</span>
            <span class="drc-profile-value">{{ shippingText(viewOrder) }}</span>
          </div>
          <div class="drc-profile-field drc-profile-field--full">
            <span class="drc-profile-label">Catatan</span>
            <span class="drc-profile-value white-space-pre-wrap">{{ viewOrder.notes || '—' }}</span>
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined size="small" @click="showOrderDialog = false" />
        <Button
          v-if="can('order_update') && viewOrder"
          label="Ubah"
          icon="pi pi-pencil"
          size="small"
          @click="showOrderDialog = false; openOrderEditModal(viewOrder)"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showDeleteModal"
      variant="danger"
      icon="pi pi-exclamation-triangle"
      title="Hapus Data"
      subtitle="Tindakan ini memerlukan konfirmasi Anda"
      size="sm"
      @hide="closeDeleteModal"
    >
      <div class="fw-modal-status">
        <span class="fw-modal-status__glyph" aria-hidden="true">
          <i class="pi pi-trash" />
        </span>
        <p class="fw-modal-status__title">Yakin ingin menghapus data ini?</p>
        <p class="fw-modal-status__text">
          Data yang dihapus tidak dapat dikembalikan. Semua pesanan terkait pelanggan ini juga ikut terhapus.
        </p>
        <div v-if="customer" class="fw-modal-info-box">
          <i class="pi pi-file fw-modal-info-box__icon" aria-hidden="true" />
          <div class="min-w-0">
            <div class="fw-modal-info-box__value">{{ customer.name }}</div>
            <div class="fw-modal-info-box__meta">Kode: {{ customer.code }}</div>
          </div>
        </div>
      </div>
      <template #footer>
        <Button
          label="Batal"
          severity="secondary"
          outlined
          size="small"
          :disabled="deleteSaving"
          @click="closeDeleteModal"
        />
        <Button
          label="Ya, Hapus Data"
          icon="pi pi-trash"
          severity="danger"
          size="small"
          :loading="deleteSaving"
          @click="confirmDeleteCustomer"
        />
      </template>
    </AppModalDialog>
  </div>
</template>
