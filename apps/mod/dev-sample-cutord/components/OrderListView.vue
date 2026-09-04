<script setup>
/**
 * List Order + Customer (join) — shell header/body/footer, DataTable native, filter drawer.
 */
import { FilterMatchMode } from '@primevue/core/api';
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Column from 'primevue/column';
import ContextMenu from 'primevue/contextmenu';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import Drawer from 'primevue/drawer';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import MultiSelect from 'primevue/multiselect';
import Popover from 'primevue/popover';
import Select from 'primevue/select';
import Skeleton from 'primevue/skeleton';
import ToggleSwitch from 'primevue/toggleswitch';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import AppTableSearchBar from '@/components/ui/AppTableSearchBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import {
  CUSTOMER_STATUS_LABEL,
  ORDER_STATUS_LABEL,
  PAYMENT_METHOD_LABEL,
  paymentMethodLabel,
  unwrapList,
} from '../helpers.ts';
import CustomerFormView from './CustomerFormView.vue';
import DscHighlightText from './DscHighlightText.vue';
import DscModalDialog from './DscModalDialog.vue';
import DscStatusTag from './DscStatusTag.vue';
import DscVerifiedMark from './DscVerifiedMark.vue';
import OrderFormView from './OrderFormView.vue';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'dev-sample-cutord';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { confirmDelete } = useSwal();
const toast = useToast();
const { formatCurrency, formatDate, formatUserFacingError } = useUtils();
/** Style tabel dari Konfigurasi Tampilan. */
const { tableStyle } = useFwTableStyle();
/** Paginasi default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Filter match mode PrimeVue untuk kolom. */
function initFilters() {
  return {
    global: { value: null, matchMode: FilterMatchMode.CONTAINS },
    id: { value: null, matchMode: FilterMatchMode.EQUALS },
    order_number: { value: null, matchMode: FilterMatchMode.CONTAINS },
    order_date: { value: null, matchMode: FilterMatchMode.DATE_IS },
    customer_name: { value: null, matchMode: FilterMatchMode.CONTAINS },
    customer_company: { value: null, matchMode: FilterMatchMode.CONTAINS },
    total_amount: { value: null, matchMode: FilterMatchMode.EQUALS },
    order_status: { value: null, matchMode: FilterMatchMode.EQUALS },
    payment_method: { value: null, matchMode: FilterMatchMode.EQUALS },
    customer_city: { value: null, matchMode: FilterMatchMode.CONTAINS },
    customer_country: { value: null, matchMode: FilterMatchMode.CONTAINS },
    customer_status: { value: null, matchMode: FilterMatchMode.EQUALS },
  };
}

/** Filter objek PrimeVue (global + per kolom). */
const filters = ref(initFilters());
/** Loading tabel. */
const loading = ref(false);
/** Sudah pernah selesai muat. */
const hasLoadedOnce = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Baris order halaman ini. */
const items = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword di input search. */
const keyword = ref('');
/** Keyword yang diterapkan ke API + highlight. */
const appliedKeyword = ref('');
/** MultiSelect status order (drawer / toolbar). */
const orderStatusFilter = ref([]);
/** Draft status di drawer. */
const draftOrderStatuses = ref([]);
/** Row group subheader per pelanggan. */
const groupByCustomer = ref(true);
/** Baris terpilih checkbox. */
const selectedOrders = ref([]);
/** Ref DataTable untuk export CSV. */
const ordersTableRef = ref(null);
/** Ref context menu. */
const contextMenuRef = ref(null);
/** Baris context menu. */
const contextMenuSelection = ref(null);
/** Ref popover kolom. */
const columnsOverlayRef = ref(null);
/** Ref menu aksi header. */
const aksiMenuRef = ref(null);
/** Root list untuk sticky thead offset. */
const listRootRef = ref(null);
/** Drawer filter. */
const filterDrawerVisible = ref(false);
/** Jumlah baris skeleton. */
const SKELETON_ROWS = 8;

/** Kolom yang boleh disembunyikan. */
const COLUMN_PANEL_DEFS = [
  { key: 'order_date', label: 'Tgl Order', icon: 'pi pi-calendar' },
  { key: 'avatar_url', label: 'Avatar', icon: 'pi pi-image' },
  { key: 'customer_name', label: 'Pelanggan', icon: 'pi pi-user' },
  { key: 'customer_company', label: 'Perusahaan', icon: 'pi pi-building' },
  { key: 'total_amount', label: 'Total', icon: 'pi pi-money-bill' },
  { key: 'order_status', label: 'Status Order', icon: 'pi pi-tag' },
  { key: 'payment_method', label: 'Bayar', icon: 'pi pi-wallet' },
  { key: 'customer_city', label: 'Kota', icon: 'pi pi-map-marker' },
  { key: 'customer_country', label: 'Negara', icon: 'pi pi-globe' },
  { key: 'customer_status', label: 'Status Cust.', icon: 'pi pi-users' },
];

/** Visibilitas kolom data (kolom sekunder default tersembunyi agar tabel lebih rapat). */
const columnVisibility = reactive({
  order_date: true,
  avatar_url: false,
  customer_name: true,
  customer_company: true,
  total_amount: true,
  order_status: true,
  payment_method: true,
  customer_city: false,
  customer_country: false,
  customer_status: true,
});

/** Sort multi-kolom server. */
const multiSortMeta = ref([{ field: 'order_date', order: -1 }]);

/** Dialog detail. */
const showDetail = ref(false);
/** Baris detail aktif. */
const selectedRow = ref(null);

/** Dialog form order. */
const showOrderModal = ref(false);
/** Mode form order: create | edit. */
const orderModalMode = ref('create');
/** Baris order untuk edit. */
const orderModalRow = ref(null);
/** Key remount form order. */
const orderModalKey = ref(0);
/** Ref form order. */
const orderModalRef = ref(null);
/** Loading simpan order. */
const orderModalSaving = ref(false);

/** Dialog form pelanggan. */
const showCustomerModal = ref(false);
/** Mode form pelanggan. */
const customerModalMode = ref('create');
/** ID pelanggan edit. */
const customerModalId = ref(null);
/** Key remount form pelanggan. */
const customerModalKey = ref(0);
/** Ref form pelanggan. */
const customerModalRef = ref(null);
/** Loading simpan pelanggan. */
const customerModalSaving = ref(false);

/** Timer debounce filter kolom. */
let filterDebounceTimer = null;
/** Observer tinggi thead. */
let theadResizeObserver = null;

/** Opsi status order (label UI). */
const columnOrderStatusOptions = Object.entries(ORDER_STATUS_LABEL).map(([value, label]) => ({ label, value }));
/** Opsi status pelanggan. */
const columnCustomerStatusOptions = Object.entries(CUSTOMER_STATUS_LABEL).map(([value, label]) => ({ label, value }));
/** Opsi metode bayar. */
const columnPaymentMethodOptions = Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ label, value }));

/** Sorting aktif dari Konfigurasi Tampilan. */
const sortColumnsEnabled = computed(() => tableStyle.value.sortEnabled !== false);

/** Ada filter status aktif. */
const hasActiveFilters = computed(() => orderStatusFilter.value.length > 0);

/** Ada search atau filter. */
const hasSearchOrFilter = computed(() => !!appliedKeyword.value || hasActiveFilters.value);

/** Judul empty state. */
const emptyTitle = computed(() =>
  hasSearchOrFilter.value ? 'Tidak ada order yang cocok' : 'Belum ada order',
);

/** Deskripsi empty state. */
const emptyDescription = computed(() => {
  if (appliedKeyword.value && hasActiveFilters.value) {
    return 'Tidak ditemukan order untuk kata kunci dan filter yang dipilih. Coba ubah pencarian atau reset filter.';
  }
  if (appliedKeyword.value) {
    return `Tidak ada hasil untuk “${appliedKeyword.value}”. Coba kata kunci lain, atau hapus pencarian.`;
  }
  if (hasActiveFilters.value) {
    return 'Filter status yang aktif tidak menemukan order. Ubah kriteria di panel Filter, atau reset.';
  }
  return 'Belum ada data order. Tambah order baru untuk mulai mengelola pesanan dan pelanggan.';
});

/** Skeleton hanya muat pertama. */
const showTableSkeleton = computed(
  () => loading.value && items.value.length === 0 && !hasLoadedOnce.value,
);

/** Soft-refresh opacity. */
const isSoftRefreshing = computed(() => loading.value && hasLoadedOnce.value);

/** Kelas wrapper tabel. */
const tableWrapperClass = computed(() => [
  'dsc-table-wrap',
  'app-table-wrapper',
  !tableStyle.value.verticalBorder ? 'app-table--no-vertical' : '',
  !tableStyle.value.sortEnabled ? 'app-table--sort-disabled' : '',
  !tableStyle.value.rowHover ? 'app-table--no-row-hover' : '',
  tableStyle.value.fontSize ? 'app-table--custom-font' : '',
]);

/** CSS vars tabel. */
const tableWrapperStyle = computed(() => {
  const style = {
    '--fw-table-header-bg': tableStyle.value.headerBg,
    '--fw-table-row-height': tableStyle.value.rowHeight,
  };
  if (tableStyle.value.headerBgDark) style['--fw-table-header-bg-dark'] = tableStyle.value.headerBgDark;
  if (tableStyle.value.fontSize) style['--fw-table-font-size'] = tableStyle.value.fontSize;
  return style;
});

/** Toggle popover kolom. */
function toggleColumnPanel(event) {
  columnsOverlayRef.value?.toggle(event);
}

/** Toggle menu aksi header. */
function toggleAksiMenu(event) {
  aksiMenuRef.value?.toggle(event);
}

/** Tampilkan semua kolom data. */
function showAllDataColumns() {
  for (const d of COLUMN_PANEL_DEFS) columnVisibility[d.key] = true;
}

/** Ekspor CSV halaman / seleksi. */
function exportOrdersCsv(selectionOnly) {
  const dt = ordersTableRef.value;
  if (!dt) {
    toast.warning('Tabel belum siap.');
    return;
  }
  if (selectionOnly && (!selectedOrders.value || selectedOrders.value.length === 0)) {
    toast.warning('Pilih minimal satu order.');
    return;
  }
  dt.exportCSV({ selectionOnly: !!selectionOnly });
  const n = selectionOnly ? selectedOrders.value.length : items.value.length;
  toast.success(
    selectionOnly
      ? `CSV diunduh (${n} order terpilih).`
      : `CSV diunduh (${n} baris di halaman ini). Total data: ${total.value}.`,
  );
}

/** Sinkron keyword global ke filters. */
function syncGlobalFilterFromKeyword() {
  filters.value.global.value = appliedKeyword.value || null;
}

/** Buka drawer filter. */
function openFilterDrawer() {
  draftOrderStatuses.value = [...orderStatusFilter.value];
  filterDrawerVisible.value = true;
}

/** Terapkan filter drawer. */
function applyFilterDrawer() {
  orderStatusFilter.value = [...draftOrderStatuses.value];
  filterDrawerVisible.value = false;
  first.value = 0;
  void load();
}

/** Reset filter drawer + aktif. */
function resetFilters() {
  draftOrderStatuses.value = [];
  orderStatusFilter.value = [];
  filters.value = initFilters();
  keyword.value = '';
  appliedKeyword.value = '';
  filterDrawerVisible.value = false;
  first.value = 0;
  void load();
}

/** Cari dari search bar / Enter. */
function handleSearch() {
  appliedKeyword.value = (keyword.value || '').trim();
  syncGlobalFilterFromKeyword();
  first.value = 0;
  void load();
}

/** Enter pada input search. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') {
    e.preventDefault();
    handleSearch();
  }
}

/** Clear keyword. */
function clearKeyword() {
  keyword.value = '';
  appliedKeyword.value = '';
  syncGlobalFilterFromKeyword();
  first.value = 0;
  void load();
}

/** Refresh tabel. */
function handleRefresh() {
  void load();
}

/** Format tanggal tampilan. */
function fmtDate(str) {
  if (!str) return '—';
  return formatDate(str, 'DM3Y');
}

/** Format uang. */
function fmtMoney(value) {
  if (value == null) return '—';
  return formatCurrency(value);
}

/** Kunci grup pelanggan. */
function customerGroupKey(row) {
  if (row == null) return '';
  return row.customer_name == null ? '' : String(row.customer_name);
}

/** Nominal baris untuk agregat grup. */
function rowGroupTotalAmountValue(raw) {
  if (raw == null || raw === '') return 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

/** Agregat per grup di halaman. */
const groupAggregatesByFirstRowId = computed(() => {
  const list = items.value;
  const map = new Map();
  let i = 0;
  while (i < list.length) {
    const row = list[i];
    const gk = customerGroupKey(row);
    let count = 0;
    let totalAmount = 0;
    let j = i;
    while (j < list.length && customerGroupKey(list[j]) === gk) {
      count++;
      totalAmount += rowGroupTotalAmountValue(list[j]?.total_amount);
      j++;
    }
    if (row?.id != null) map.set(row.id, { count, totalAmount });
    i = j;
  }
  return map;
});

/** Stats grup untuk baris header. */
function rowGroupStatsOnPage(row) {
  if (row?.id == null) return { count: 0, totalAmount: 0 };
  return groupAggregatesByFirstRowId.value.get(row.id) ?? { count: 0, totalAmount: 0 };
}

/** Offset sticky subheader = tinggi thead. */
function bindTheadStickyOffset() {
  const root = listRootRef.value;
  if (!root) return;
  const thead = root.querySelector('.p-datatable-scrollable-table .p-datatable-thead');
  if (!thead) return;
  const apply = () => {
    const h = Math.ceil(thead.getBoundingClientRect().height);
    root.style.setProperty('--fw-dt-thead-offset', `${h}px`);
  };
  apply();
  theadResizeObserver?.disconnect();
  theadResizeObserver = new ResizeObserver(apply);
  theadResizeObserver.observe(thead);
}

/** Menu aksi SplitButton. */
const aksiMenuItems = computed(() => [
  {
    label: 'Order Baru',
    icon: 'pi pi-fw pi-cart-plus',
    visible: can('order_insert'),
    command: () => openOrderModal('create'),
  },
  {
    label: 'Edit Order',
    icon: 'pi pi-fw pi-pencil',
    visible: can('order_update'),
    command: () => openOrderModal('edit'),
  },
  {
    label: 'Hapus Order',
    icon: 'pi pi-fw pi-trash',
    visible: can('order_delete'),
    command: () => confirmDeleteOrders(),
  },
  { separator: true },
  {
    label: 'Pelanggan Baru',
    icon: 'pi pi-fw pi-user-plus',
    visible: can('customer_insert'),
    command: () => openCustomerModal('create'),
  },
  {
    label: 'Edit Pelanggan',
    icon: 'pi pi-fw pi-user-edit',
    visible: can('customer_update'),
    command: () => openCustomerModal('edit'),
  },
  {
    label: 'Hapus Pelanggan',
    icon: 'pi pi-fw pi-user-minus',
    visible: can('customer_delete'),
    command: () => confirmDeleteCustomers(),
  },
  { separator: true },
  {
    label: 'CSV Halaman',
    icon: 'pi pi-fw pi-download',
    visible: can('data_list'),
    command: () => exportOrdersCsv(false),
  },
  {
    label: 'CSV Terpilih',
    icon: 'pi pi-fw pi-list-check',
    visible: can('data_list'),
    command: () => exportOrdersCsv(true),
  },
]);

/** Item context menu. */
const contextMenuItems = computed(() => [
  { label: 'Lihat detail', icon: 'pi pi-fw pi-eye', command: () => openDetailFromContext() },
  { separator: true },
  { label: 'Salin no. order', icon: 'pi pi-fw pi-copy', command: () => copyField('order_number', 'Nomor order') },
  { label: 'Salin nama pelanggan', icon: 'pi pi-fw pi-user', command: () => copyField('customer_name', 'Nama pelanggan') },
]);

/** Buka detail dari context. */
function openDetailFromContext() {
  const row = contextMenuSelection.value;
  if (row) {
    selectedRow.value = row;
    showDetail.value = true;
  }
}

/** Salin field ke clipboard. */
async function copyField(field, label) {
  const row = contextMenuSelection.value;
  const text = row?.[field] != null ? String(row[field]) : '';
  if (!text) {
    toast.error(`Tidak ada ${label} untuk disalin`);
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${label} disalin`);
  } catch {
    toast.warning('Clipboard tidak tersedia');
  }
}

/** Tampilkan context menu baris. */
function onRowContextMenu(event) {
  contextMenuSelection.value = event.data ?? null;
  contextMenuRef.value?.show(event.originalEvent);
}

/** Muat list order. */
async function load() {
  loading.value = true;
  pageError.value = '';
  try {
    const orderStatuses = Array.isArray(orderStatusFilter.value)
      ? [...new Set(orderStatusFilter.value.filter((s) => s != null && String(s).trim() !== ''))]
      : [];
    syncGlobalFilterFromKeyword();
    const res = await module(MODULE_ID, 'data', 'list', {
      first: first.value,
      rows: limit.value,
      multi_sort_meta: multiSortMeta.value.length ? multiSortMeta.value : undefined,
      filters: filters.value,
      order_statuses: orderStatuses.length ? orderStatuses : undefined,
      ...(groupByCustomer.value ? { row_group_by: 'customer_name' } : {}),
    });
    items.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    items.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
    hasLoadedOnce.value = true;
    selectedOrders.value = [];
    nextTick(() => bindTheadStickyOffset());
  }
}

/** Sync multi-sort dari event. */
function syncMultiSortFromEvent(event) {
  if (event && Array.isArray(event.multiSortMeta)) {
    multiSortMeta.value = event.multiSortMeta.map((m) => ({ field: m.field, order: m.order }));
  }
}

/** Lazy sort / page dari DataTable. */
function onLazyLoad(event) {
  if (event) {
    first.value = event.first ?? first.value;
    if (event.rows != null) limit.value = event.rows;
    syncMultiSortFromEvent(event);
  }
  void load();
}

/** Filter kolom (debounce). */
function onFilterLazyLoad(event) {
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer);
  filterDebounceTimer = setTimeout(() => {
    if (event) {
      first.value = event.first ?? 0;
      if (event.rows != null) limit.value = event.rows;
      syncMultiSortFromEvent(event);
    }
    void load();
  }, 280);
}

/** Page change dari AppPaginatorBar. */
function onPage(event) {
  onPaginatorPage(event);
  void load();
}

/** ID pelanggan unik dari seleksi. */
function distinctCustomerIdsFromSelection() {
  return [...new Set(selectedOrders.value.map((r) => r.customer_id).filter((id) => id != null))];
}

/** Hapus order. */
async function confirmDeleteOrders(explicitIds = null) {
  if (!can('order_delete')) return;
  const ids =
    explicitIds != null
      ? [...new Set(explicitIds.map((id) => Number(id)).filter((n) => n > 0))]
      : selectedOrders.value.map((r) => r.id).filter((id) => id != null);
  if (ids.length === 0) {
    toast.warning('Pilih minimal satu order.');
    return;
  }
  const ok = await confirmDelete(
    ids.length > 1 ? `Hapus ${ids.length} order?` : 'Hapus order ini?',
    'Order yang dipilih akan dihapus permanen.',
  );
  if (!ok) return;
  try {
    await module(MODULE_ID, 'order', 'delete', { ids });
    toast.success(ids.length > 1 ? `${ids.length} order dihapus.` : 'Order dihapus.');
    await load();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Hapus pelanggan. */
async function confirmDeleteCustomers(explicitCustomerIds = null) {
  if (!can('customer_delete')) return;
  const ids =
    explicitCustomerIds != null
      ? [...new Set(explicitCustomerIds.map((id) => Number(id)).filter((n) => n > 0))]
      : distinctCustomerIdsFromSelection();
  if (ids.length === 0) {
    toast.warning('Pilih order untuk menentukan pelanggan yang dihapus.');
    return;
  }
  const ok = await confirmDelete(
    ids.length > 1 ? `Hapus ${ids.length} pelanggan?` : 'Hapus pelanggan ini?',
    'Pelanggan dan semua order terkait akan dihapus (cascade).',
  );
  if (!ok) return;
  try {
    await module(MODULE_ID, 'customer', 'delete', { ids });
    toast.success(ids.length > 1 ? `${ids.length} pelanggan dihapus.` : 'Pelanggan dihapus.');
    await load();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/**
 * Buka modal order.
 * @param {'create'|'edit'} mode
 * @param {Record<string, unknown>|null} [row]
 */
function openOrderModal(mode, row = null) {
  if (mode === 'create' && !can('order_insert')) return;
  if (mode === 'edit' && !can('order_update')) return;
  let r = null;
  if (mode === 'edit') {
    r = row && row.id != null ? row : null;
    if (!r) {
      if (selectedOrders.value.length !== 1) {
        toast.warning('Pilih tepat satu order untuk diedit.');
        return;
      }
      r = selectedOrders.value[0];
    }
  }
  orderModalMode.value = mode;
  orderModalRow.value = r;
  orderModalKey.value += 1;
  showOrderModal.value = true;
}

/** Simpan dari footer modal order. */
async function submitOrderModal() {
  const ok = await orderModalRef.value?.save?.();
  if (ok) {
    showOrderModal.value = false;
    await load();
  }
}

/**
 * Buka modal pelanggan.
 * @param {'create'|'edit'} mode
 * @param {Record<string, unknown>|null} [contextRow]
 */
function openCustomerModal(mode, contextRow = null) {
  if (mode === 'create' && !can('customer_insert')) return;
  if (mode === 'edit' && !can('customer_update')) return;
  if (mode === 'edit') {
    let cid = contextRow?.customer_id != null ? Number(contextRow.customer_id) : 0;
    if (!cid) {
      if (selectedOrders.value.length !== 1) {
        toast.warning('Pilih satu baris order untuk mengedit pelanggan terkait.');
        return;
      }
      cid = Number(selectedOrders.value[0].customer_id);
    }
    if (!cid) {
      toast.warning('Pelanggan tidak dikenali pada baris ini.');
      return;
    }
    customerModalId.value = cid;
  } else {
    customerModalId.value = null;
  }
  customerModalMode.value = mode;
  customerModalKey.value += 1;
  showCustomerModal.value = true;
}

/** Simpan dari footer modal pelanggan. */
async function submitCustomerModal() {
  const ok = await customerModalRef.value?.save?.();
  if (ok) {
    showCustomerModal.value = false;
    await load();
  }
}

/** Nomor urut baris. */
function rowNumber(index) {
  return first.value + index + 1;
}

watch(groupByCustomer, () => {
  first.value = 0;
  void load();
});

watch(columnVisibility, () => nextTick(bindTheadStickyOffset), { deep: true });

onMounted(() => {
  void load();
});

onUnmounted(() => {
  if (filterDebounceTimer) clearTimeout(filterDebounceTimer);
  theadResizeObserver?.disconnect();
  theadResizeObserver = null;
});

defineExpose({ reload: load });
</script>

<template>
  <div ref="listRootRef" class="dsc-list-root">
    <AppPageAlert v-if="pageError" class="mb-2 shrink-0">{{ pageError }}</AppPageAlert>

    <div class="dsc-shell">
      <header class="dsc-shell-header">
        <div class="dsc-shell-header-text min-w-0">
          <h1 class="dsc-page-title">
            <i class="ti ti-shopping-cart" aria-hidden="true" />
            <span>Order &amp; Customer</span>
          </h1>
          <p class="dsc-page-subtitle">
            Kelola order dan data pelanggan terkait dalam satu daftar.
          </p>
        </div>
        <div class="dsc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button
            v-if="aksiMenuItems.some((i) => i.visible)"
            icon="pi pi-ellipsis-v"
            severity="secondary"
            outlined
            rounded
            size="small"
            aria-label="Menu aksi lainnya"
            @click="toggleAksiMenu"
          />
          <Menu
            ref="aksiMenuRef"
            :model="aksiMenuItems.filter((i) => i.separator || i.visible)"
            popup
            class="dsc-aksi-menu text-sm"
          />
          <Button
            v-if="can('order_insert')"
            label="Order Baru"
            icon="pi pi-plus"
            size="small"
            @click="openOrderModal('create')"
          />
        </div>
      </header>

      <div class="dsc-shell-body">
        <div class="dsc-card dsc-table-panel overflow-hidden flex flex-column flex-1 min-h-0">
          <div class="dsc-toolbar px-3 py-2">
            <AppTableSearchBar
              :loading="loading"
              :show-search="false"
              :has-active-filters="hasActiveFilters"
              :filter-panel-visible="filterDrawerVisible"
              @filter="openFilterDrawer"
            >
              <template #search>
                <IconField class="dsc-toolbar-search dsc-search-field">
                  <InputIcon class="pi pi-search" />
                  <InputText
                    v-model="keyword"
                    class="w-full"
                    placeholder="Cari no. order, pelanggan, perusahaan…"
                    size="small"
                    @keydown="onSearchKeydown"
                  />
                  <InputIcon
                    v-if="keyword"
                    class="pi pi-times dsc-search-clear"
                    role="button"
                    tabindex="0"
                    aria-label="Hapus kata kunci"
                    @click="clearKeyword"
                    @keydown.enter.prevent="clearKeyword"
                  />
                </IconField>
              </template>
              <template #actions>
                <div class="dsc-toolbar-tools flex align-items-center gap-1 flex-wrap">
                  <span
                    class="dsc-toolbar-group flex align-items-center gap-2"
                    title="Kelompokkan baris per nama pelanggan"
                  >
                    <label
                      for="dsc-rowgroup"
                      class="dsc-toolbar-group-label text-color-secondary white-space-nowrap cursor-pointer"
                    >Grup</label>
                    <ToggleSwitch
                      id="dsc-rowgroup"
                      v-model="groupByCustomer"
                      aria-label="Aktifkan subheader grup per pelanggan"
                    />
                  </span>
                  <Button
                    icon="pi pi-table"
                    severity="secondary"
                    outlined
                    rounded
                    size="small"
                    aria-label="Tampilkan atau sembunyikan kolom"
                    @click="toggleColumnPanel"
                  />
                  <Button
                    icon="pi pi-download"
                    severity="secondary"
                    outlined
                    size="small"
                    label="Export"
                    :disabled="!items.length || loading"
                    aria-label="Ekspor CSV halaman ini"
                    @click="exportOrdersCsv(false)"
                  />
                  <Button
                    icon="pi pi-refresh"
                    severity="secondary"
                    outlined
                    rounded
                    size="small"
                    aria-label="Refresh tabel"
                    :loading="loading"
                    @click="handleRefresh"
                  />
                </div>
              </template>
            </AppTableSearchBar>

            <div
              v-if="selectedOrders.length"
              class="dsc-selection-bar flex align-items-center justify-content-between gap-2 flex-wrap mt-2"
            >
              <span class="text-sm text-color-secondary">
                <strong class="text-color">{{ selectedOrders.length }}</strong> order dipilih
              </span>
              <div class="flex align-items-center gap-1 flex-wrap">
                <Button
                  v-if="can('order_update')"
                  label="Edit"
                  icon="pi pi-pencil"
                  severity="secondary"
                  text
                  size="small"
                  :disabled="selectedOrders.length !== 1"
                  @click="openOrderModal('edit')"
                />
                <Button
                  v-if="can('order_delete')"
                  label="Hapus"
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  size="small"
                  @click="confirmDeleteOrders()"
                />
                <Button
                  label="Batal"
                  severity="secondary"
                  text
                  size="small"
                  @click="selectedOrders = []"
                />
              </div>
            </div>
          </div>

          <Popover ref="columnsOverlayRef" class="dsc-column-toggle-panel">
            <div class="flex flex-column gap-3" style="min-width: 15rem">
              <div class="flex align-items-center justify-content-between gap-2">
                <span class="text-sm font-semibold text-color">Kolom tabel</span>
                <Button
                  label="Semua"
                  icon="pi pi-eye"
                  size="small"
                  severity="secondary"
                  text
                  class="text-xs p-1"
                  @click="showAllDataColumns"
                />
              </div>
              <div class="flex flex-column gap-1 dsc-col-toggle-scroll">
                <div
                  v-for="col in COLUMN_PANEL_DEFS"
                  :key="col.key"
                  class="flex align-items-center justify-content-between gap-2 py-1"
                >
                  <div class="flex align-items-center gap-2 min-w-0 flex-1">
                    <i :class="[col.icon, 'text-color-secondary flex-shrink-0']" aria-hidden="true" />
                    <span class="text-sm text-color truncate">{{ col.label }}</span>
                  </div>
                  <Button
                    :icon="columnVisibility[col.key] ? 'pi pi-eye' : 'pi pi-eye-slash'"
                    :severity="columnVisibility[col.key] ? 'secondary' : 'danger'"
                    text
                    rounded
                    size="small"
                    :aria-label="(columnVisibility[col.key] ? 'Sembunyikan ' : 'Tampilkan ') + col.label"
                    @click="columnVisibility[col.key] = !columnVisibility[col.key]"
                  />
                </div>
              </div>
              <p class="text-xs text-color-secondary m-0 line-height-3">
                Kolom pilih, <strong>#</strong>, <strong>ID</strong>, <strong>No. Order</strong> tetap tampil.
              </p>
            </div>
          </Popover>

          <div :class="tableWrapperClass" :style="tableWrapperStyle">
            <ContextMenu ref="contextMenuRef" :model="contextMenuItems" @hide="contextMenuSelection = null" />

            <DataTable
              ref="ordersTableRef"
              v-model:selection="selectedOrders"
              v-model:filters="filters"
              :value="items"
              data-key="id"
              lazy
              filter-display="menu"
              :loading="showTableSkeleton"
              sort-mode="multiple"
              v-model:multi-sort-meta="multiSortMeta"
              removable-sort
              scrollable
              scroll-height="flex"
              resizable-columns
              column-resize-mode="expand"
              :row-group-mode="groupByCustomer ? 'subheader' : undefined"
              :group-rows-by="groupByCustomer ? 'customer_name' : undefined"
              :striped-rows="tableStyle.striped !== false"
              :row-hover="tableStyle.rowHover !== false"
              :show-gridlines="!!tableStyle.verticalBorder"
              class="dsc-table dsc-datatable-advanced p-datatable-sm"
              :class="{ 'dsc-table--refreshing': isSoftRefreshing }"
              @sort="onLazyLoad"
              @filter="onFilterLazyLoad"
              @row-contextmenu="onRowContextMenu"
            >
              <template #groupheader="{ data }">
                <div class="dsc-rowgroup-bar">
                  <div class="flex align-items-center gap-2 flex-wrap min-w-0 flex-1">
                    <div class="dsc-rowgroup-sticky-cluster flex align-items-center gap-2 flex-shrink-0">
                      <span class="dsc-rowgroup-avatar" aria-hidden="true">
                        <Avatar
                          :image="data.avatar_url || undefined"
                          :label="data.avatar_url ? undefined : (data.customer_name || '?').slice(0, 1)"
                          shape="circle"
                          size="small"
                        />
                      </span>
                      <span class="dsc-rowgroup-name text-sm font-semibold text-color white-space-nowrap">
                        {{ data.customer_name || '—' }}
                      </span>
                      <span
                        v-if="data.customer_code"
                        class="dsc-rowgroup-code dsc-mono text-color-secondary"
                      >{{ data.customer_code }}</span>
                    </div>
                    <div v-if="groupByCustomer" class="dsc-rowgroup-stats flex align-items-center gap-2 flex-wrap flex-shrink-0">
                      <span class="dsc-chip dsc-chip--muted">{{ rowGroupStatsOnPage(data).count }} order</span>
                      <span class="dsc-chip dsc-chip--info">{{ fmtMoney(rowGroupStatsOnPage(data).totalAmount) }}</span>
                    </div>
                  </div>
                  <div
                    v-if="groupByCustomer && data.customer_id != null"
                    class="dsc-rowgroup-actions flex align-items-center gap-0 flex-shrink-0"
                    @click.stop
                  >
                    <Button
                      v-if="can('customer_update')"
                      icon="pi pi-user-edit"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      :aria-label="'Edit pelanggan ' + (data.customer_name || data.customer_id)"
                      @click="openCustomerModal('edit', data)"
                    />
                    <Button
                      v-if="can('customer_delete')"
                      icon="pi pi-user-minus"
                      severity="danger"
                      text
                      rounded
                      size="small"
                      :aria-label="'Hapus pelanggan ' + (data.customer_name || data.customer_id)"
                      @click="confirmDeleteCustomers([data.customer_id])"
                    />
                  </div>
                </div>
              </template>

              <Column
                selection-mode="multiple"
                frozen
                align-frozen="left"
                :show-filter-menu="false"
                header-style="width: 2.75rem"
                style="width: 2.75rem; text-align: center"
              />
              <Column
                header="#"
                :show-filter-menu="false"
                frozen
                align-frozen="left"
                style="width: 3.5rem; text-align: center"
              >
                <template #body="{ index }">{{ rowNumber(index) }}</template>
              </Column>
              <Column
                field="id"
                header="ID"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                frozen
                align-frozen="left"
                style="width: 5rem"
              >
                <template #filter="{ filterModel }">
                  <InputText v-model="filterModel.value" type="text" inputmode="numeric" placeholder="ID" class="w-full" size="small" />
                </template>
              </Column>
              <Column
                field="order_number"
                header="No. Order"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                frozen
                align-frozen="left"
                style="min-width: 9rem"
              >
                <template #body="{ data }">
                  <DscHighlightText :text="data.order_number" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column
                field="order_date"
                header="Tgl Order"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                data-type="date"
                :hidden="!columnVisibility.order_date"
                style="min-width: 7rem"
              >
                <template #body="{ data }">{{ fmtDate(data.order_date) }}</template>
                <template #filter="{ filterModel }">
                  <DatePicker v-model="filterModel.value" date-format="mm/dd/yy" placeholder="mm/dd/yyyy" />
                </template>
              </Column>
              <Column
                field="avatar_url"
                header=""
                :sortable="false"
                :show-filter-menu="false"
                :hidden="!columnVisibility.avatar_url"
                style="width: 3rem"
              >
                <template #body="{ data }">
                  <Avatar :image="data.avatar_url || undefined" shape="circle" size="small" />
                </template>
              </Column>
              <Column
                field="customer_name"
                header="Pelanggan"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.customer_name"
                style="min-width: 10rem"
              >
                <template #body="{ data }">
                  <DscHighlightText :text="data.customer_name" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column
                field="customer_company"
                header="Perusahaan"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.customer_company"
                style="min-width: 9rem"
              >
                <template #body="{ data }">
                  <DscHighlightText :text="data.customer_company || '—'" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column
                field="total_amount"
                header="Total"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.total_amount"
                style="width: 8rem"
                body-class="dsc-cell-amount text-right"
              >
                <template #body="{ data }">
                  <span class="dsc-mono dsc-mono--bold">{{ fmtMoney(data.total_amount) }}</span>
                </template>
                <template #filter="{ filterModel }">
                  <InputNumber v-model="filterModel.value" :min-fraction-digits="0" :max-fraction-digits="2" placeholder="Nominal" class="w-full" />
                </template>
              </Column>
              <Column
                field="order_status"
                header="Status Order"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.order_status"
                style="width: 8rem"
              >
                <template #body="{ data }">
                  <DscStatusTag :status="data.order_status" kind="order" />
                </template>
                <template #filter="{ filterModel }">
                  <Select
                    v-model="filterModel.value"
                    :options="columnOrderStatusOptions"
                    option-label="label"
                    option-value="value"
                    placeholder="Status"
                    class="w-full"
                    size="small"
                    show-clear
                  />
                </template>
              </Column>
              <Column
                field="payment_method"
                header="Bayar"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.payment_method"
                style="width: 7rem"
              >
                <template #body="{ data }">{{ paymentMethodLabel(data.payment_method) }}</template>
                <template #filter="{ filterModel }">
                  <Select
                    v-model="filterModel.value"
                    :options="columnPaymentMethodOptions"
                    option-label="label"
                    option-value="value"
                    placeholder="Metode"
                    class="w-full"
                    size="small"
                    show-clear
                  />
                </template>
              </Column>
              <Column
                field="customer_city"
                header="Kota"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.customer_city"
                style="min-width: 7rem"
              />
              <Column
                field="customer_country"
                header="Negara"
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.customer_country"
                style="width: 6rem"
              />
              <Column
                field="customer_status"
                header="Status Cust."
                :sortable="sortColumnsEnabled"
                :show-filter-menu="true"
                :hidden="!columnVisibility.customer_status"
                style="width: 8rem"
              >
                <template #body="{ data }">
                  <DscStatusTag :status="data.customer_status" kind="customer" />
                </template>
                <template #filter="{ filterModel }">
                  <Select
                    v-model="filterModel.value"
                    :options="columnCustomerStatusOptions"
                    option-label="label"
                    option-value="value"
                    placeholder="Status"
                    class="w-full"
                    size="small"
                    show-clear
                  />
                </template>
              </Column>
              <Column
                header="Aksi"
                :sortable="false"
                :show-filter-menu="false"
                header-style="width: 5.75rem"
                style="width: 5.75rem; text-align: center"
              >
                <template #body="{ data }">
                  <div class="flex align-items-center justify-content-center gap-0" @click.stop>
                    <Button
                      v-if="can('order_update')"
                      icon="pi pi-pencil"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      :aria-label="'Edit order ' + (data.order_number || data.id)"
                      @click="openOrderModal('edit', data)"
                    />
                    <Button
                      v-if="can('order_delete')"
                      icon="pi pi-trash"
                      severity="danger"
                      text
                      rounded
                      size="small"
                      :aria-label="'Hapus order ' + (data.order_number || data.id)"
                      @click="confirmDeleteOrders([data.id])"
                    />
                  </div>
                </template>
              </Column>

              <template #loading>
                <div class="dsc-skel" role="status" aria-live="polite" aria-busy="true" aria-label="Memuat daftar order">
                  <div
                    v-for="n in SKELETON_ROWS"
                    :key="'skel-' + n"
                    class="dsc-skel-row"
                  >
                    <Skeleton width="1.5rem" height="0.75rem" />
                    <Skeleton width="4rem" height="0.75rem" />
                    <Skeleton width="8rem" height="0.75rem" />
                    <Skeleton width="6rem" height="0.75rem" />
                    <Skeleton shape="circle" size="1.5rem" />
                    <Skeleton width="9rem" height="0.75rem" />
                    <Skeleton width="7rem" height="0.75rem" />
                    <Skeleton width="5rem" height="0.75rem" />
                  </div>
                </div>
              </template>

              <template #empty>
                <div class="dsc-empty">
                  <img :src="emptyTableImg" alt="" class="dsc-empty-illust" />
                  <div class="dsc-empty-title">{{ emptyTitle }}</div>
                  <p class="dsc-empty-desc">{{ emptyDescription }}</p>
                  <div v-if="can('order_insert') && !hasSearchOrFilter" class="dsc-empty-actions">
                    <Button label="Tambah Order" icon="pi pi-plus" size="small" @click="openOrderModal('create')" />
                  </div>
                  <div v-else-if="hasSearchOrFilter" class="dsc-empty-actions">
                    <Button label="Reset filter" icon="pi pi-filter-slash" severity="secondary" outlined size="small" @click="resetFilters" />
                  </div>
                </div>
              </template>
            </DataTable>
          </div>
        </div>
      </div>

      <footer class="dsc-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          record-label="order"
          @page="onPage"
        />
      </footer>
    </div>

    <!-- Filter drawer -->
    <Drawer
      v-model:visible="filterDrawerVisible"
      position="right"
      class="dsc-filter-drawer"
      :style="{ width: 'min(var(--fw-filter-panel-width, 22rem), 92vw)' }"
      :pt="{
        root: { class: 'dsc-filter-drawer' },
        header: { class: 'dsc-filter-drawer__header' },
        content: { class: 'dsc-filter-drawer__content' },
        closeButton: { class: 'dsc-filter-drawer__close' },
      }"
    >
      <template #header>
        <div class="dsc-modal__heading">
          <span class="dsc-modal__icon" aria-hidden="true">
            <i class="pi pi-filter" />
          </span>
          <div class="dsc-modal__titles min-w-0">
            <div class="dsc-modal__title">Filter Order</div>
            <div class="dsc-modal__subtitle">Saring daftar berdasarkan status</div>
          </div>
        </div>
      </template>
      <div class="flex flex-column gap-3">
        <div class="flex flex-column gap-1">
          <label class="text-sm font-medium" for="dsc-filter-statuses">Status order</label>
          <MultiSelect
            id="dsc-filter-statuses"
            v-model="draftOrderStatuses"
            :options="columnOrderStatusOptions"
            option-label="label"
            option-value="value"
            placeholder="Semua status"
            class="w-full dsc-order-status-multiselect"
            display="chip"
            filter
            :max-selected-labels="3"
            :show-toggle-all="false"
            show-clear
          />
        </div>
        <div class="flex gap-2 justify-content-end mt-3 pt-2" style="border-top: 1px solid var(--dsc-border)">
          <Button label="Reset" severity="secondary" outlined size="small" @click="resetFilters" />
          <Button label="Terapkan" icon="pi pi-check" size="small" @click="applyFilterDrawer" />
        </div>
      </div>
    </Drawer>

    <!-- Detail order -->
    <DscModalDialog
      v-model:visible="showDetail"
      variant="info"
      icon="pi pi-eye"
      title="Detail order &amp; pelanggan"
      width="min(36rem, 96vw)"
      @hide="selectedRow = null"
    >
      <div v-if="selectedRow" class="flex flex-column gap-3">
        <div class="flex justify-content-center">
          <Avatar :image="selectedRow.avatar_url || undefined" shape="circle" size="xlarge" />
        </div>
        <div class="font-semibold">Order</div>
        <div class="dsc-detail-grid">
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">ID Order</span>
            <span>{{ selectedRow.id }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">No. Order</span>
            <span>{{ selectedRow.order_number }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Tanggal</span>
            <span>{{ fmtDate(selectedRow.order_date) }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Total</span>
            <span>{{ fmtMoney(selectedRow.total_amount) }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Status order</span>
            <DscStatusTag :status="selectedRow.order_status" kind="order" />
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Pembayaran</span>
            <span>{{ paymentMethodLabel(selectedRow.payment_method) }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Kirim — kota</span>
            <span>{{ selectedRow.shipping_city || '—' }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Kirim — negara</span>
            <span>{{ selectedRow.shipping_country || '—' }}</span>
          </div>
        </div>
        <div class="font-semibold mt-2">Pelanggan</div>
        <div class="dsc-detail-grid">
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Kode</span>
            <span>{{ selectedRow.customer_code }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Nama</span>
            <span>{{ selectedRow.customer_name }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Email</span>
            <span>{{ selectedRow.customer_email || '—' }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Perusahaan</span>
            <span>{{ selectedRow.customer_company || '—' }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Kota / Negara</span>
            <span>{{ selectedRow.customer_city || '—' }} / {{ selectedRow.customer_country || '—' }}</span>
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Status</span>
            <DscStatusTag :status="selectedRow.customer_status" kind="customer" />
          </div>
          <div class="dsc-detail-field">
            <span class="dsc-detail-label">Terverifikasi</span>
            <DscVerifiedMark :verified="!!selectedRow.customer_verified" with-label />
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Tutup" severity="secondary" @click="showDetail = false" />
      </template>
    </DscModalDialog>

    <!-- Form order -->
    <DscModalDialog
      v-model:visible="showOrderModal"
      variant="primary"
      :icon="orderModalMode === 'edit' ? 'pi pi-pencil' : 'pi pi-plus'"
      :title="orderModalMode === 'edit' ? 'Edit order' : 'Order baru'"
      dialog-class="dsc-modal--form"
      width="min(32rem, 96vw)"
      maximizable
    >
      <OrderFormView
        :key="orderModalKey"
        ref="orderModalRef"
        :order-id="orderModalMode === 'edit' ? orderModalRow?.id ?? null : null"
        :order-row="orderModalMode === 'edit' ? orderModalRow : null"
        @saving="(v) => (orderModalSaving = v)"
      />
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showOrderModal = false" />
        <Button
          :label="orderModalMode === 'edit' ? 'Simpan' : 'Tambah'"
          icon="pi pi-check"
          size="small"
          :loading="orderModalSaving"
          @click="submitOrderModal"
        />
      </template>
    </DscModalDialog>

    <!-- Form pelanggan -->
    <DscModalDialog
      v-model:visible="showCustomerModal"
      variant="primary"
      :icon="customerModalMode === 'edit' ? 'pi pi-user-edit' : 'pi pi-user-plus'"
      :title="customerModalMode === 'edit' ? 'Edit pelanggan' : 'Pelanggan baru'"
      dialog-class="dsc-modal--form"
      width="min(36rem, 96vw)"
      maximizable
    >
      <CustomerFormView
        :key="customerModalKey"
        ref="customerModalRef"
        :customer-id="customerModalId"
        @saving="(v) => (customerModalSaving = v)"
      />
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showCustomerModal = false" />
        <Button
          :label="customerModalMode === 'edit' ? 'Simpan' : 'Tambah'"
          icon="pi pi-check"
          size="small"
          :loading="customerModalSaving"
          @click="submitCustomerModal"
        />
      </template>
    </DscModalDialog>
  </div>
</template>
