<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref } from 'vue';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import CustomerDetailView from './components/CustomerDetailView.vue';
import CustomerListView from './components/CustomerListView.vue';
import './dev-ref-customer.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dev-ref-customer';

// Dispatcher API + RBAC modul ini
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatNumber, formatCurrency, formatDate, formatUserFacingError } = useUtils();

// ============================================================
// LOCAL STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** ID pelanggan terpilih untuk detail. */
const selectedCustomerId = ref(null);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Payload KPI list. */
const stats = ref(null);
/** Detail pelanggan aktif. */
const customerDetail = ref(null);
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** List perlu sync ulang (setelah mutasi di detail). */
const listDirty = ref(false);

// ============================================================
// HANDLERS
// ============================================================
/** Muat kartu statistik list. */
async function loadStats() {
  const res = await module(MODULE_ID, 'customer', 'stats', {});
  stats.value = res.result ?? null;
}

/** Muat detail pelanggan untuk layar detail. */
async function loadCustomerDetail(id) {
  const res = await module(MODULE_ID, 'customer', 'get', { id });
  customerDetail.value = res.result ?? null;
}

/**
 * Tampilkan list (tetap mounted via v-show).
 * @param {{ refresh?: boolean }} [opts] — refresh=true paksa muat ulang KPI + baris.
 */
async function goList(opts = {}) {
  const refresh = Boolean(opts.refresh);
  currentView.value = 'list';
  selectedCustomerId.value = null;
  customerDetail.value = null;
  pageError.value = '';

  const needRefresh = refresh || listDirty.value;
  if (needRefresh) {
    listDirty.value = false;
    try {
      await loadStats();
      await listRef.value?.reload?.();
    } catch (e) {
      pageError.value = formatUserFacingError(e);
    }
    return;
  }

  if (!stats.value) {
    try {
      await loadStats();
    } catch (e) {
      pageError.value = formatUserFacingError(e);
    }
  }
}

/** Kembali dari detail tanpa memuat ulang tabel. */
function onDetailBack() {
  void goList();
}

/** Setelah hapus di detail: sync list + KPI. */
function onDetailDeleted() {
  void goList({ refresh: true });
}

/** Refresh KPI tanpa ganti view (dari list). */
async function refreshStats() {
  try {
    await loadStats();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka detail pelanggan. */
async function goDetail(id) {
  selectedCustomerId.value = id;
  currentView.value = 'detail';
  pageError.value = '';
  bootLoading.value = true;
  try {
    await loadCustomerDetail(id);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    customerDetail.value = null;
  } finally {
    bootLoading.value = false;
  }
}

/** Refresh detail setelah edit customer/order via modal. */
async function onCustomerUpdated() {
  listDirty.value = true;
  const id = selectedCustomerId.value;
  if (!id) return;
  try {
    await loadCustomerDetail(id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
  void goList();
});
</script>

<template>
  <div class="module-dev-ref-customer">
    <AppPageAlert v-if="pageError" class="mb-2 shrink-0">{{ pageError }}</AppPageAlert>

    <div v-if="bootLoading && currentView !== 'list'" class="flex justify-content-center align-items-center py-6 flex-1">
      <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
    </div>

    <!-- v-show: list tetap hidup agar page/filter/rows tidak hilang saat buka detail -->
    <CustomerListView
      v-show="currentView === 'list'"
      ref="listRef"
      :stats="stats"
      :format-number="formatNumber"
      :format-currency="formatCurrency"
      :format-date="(d) => formatDate(d, 'DM3Y')"
      @view="goDetail"
      @refresh-stats="refreshStats"
    />

    <CustomerDetailView
      v-if="currentView === 'detail' && !bootLoading"
      :customer="customerDetail"
      :can-update="can('customer_update')"
      :can-insert-order="can('order_insert')"
      :format-currency="formatCurrency"
      :format-date="(d) => formatDate(d, 'DM3Y')"
      @back="onDetailBack"
      @deleted="onDetailDeleted"
      @updated="onCustomerUpdated"
    />
  </div>
</template>
