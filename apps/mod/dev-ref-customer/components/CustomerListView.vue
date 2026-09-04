<script setup>
/**
 * List Customer Management — KPI, filter drawer, DataTable, paginator, export.
 */
import { computed, onMounted, ref } from 'vue';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Drawer from 'primevue/drawer';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Select from 'primevue/select';
import Skeleton from 'primevue/skeleton';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import AppTableSearchBar from '@/components/ui/AppTableSearchBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../helpers.ts';
import CustomerFormView from './CustomerFormView.vue';
import OrderFormView from './OrderFormView.vue';
import RefCustomerKpiCards from './RefCustomerKpiCards.vue';
import RefHighlightText from './RefHighlightText.vue';
import RefStarRating from './RefStarRating.vue';
import RefStatusTag from './RefStatusTag.vue';
import RefVerifiedMark from './RefVerifiedMark.vue';
/** Ilustrasi standar empty state tabel (aset global). */
import emptyTableImg from '@/assets/fw-empty-table.png';

const props = defineProps({
  /** Statistik KPI dari parent. */
  stats: { type: Object, default: null },
  formatNumber: { type: Function, required: true },
  formatCurrency: { type: Function, required: true },
  formatDate: { type: Function, required: true },
});

const emit = defineEmits(['view', 'refresh-stats']);

/** ID modul dispatcher. */
const MODULE_ID = 'dev-ref-customer';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
/** Style tabel dari Konfigurasi Tampilan. */
const { tableStyle } = useFwTableStyle();
/** Paginasi default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Loading tabel. */
const loading = ref(false);
/** Sudah pernah selesai muat — cegah skeleton saat clear keyword dari hasil kosong. */
const hasLoadedOnce = ref(false);
/** Jumlah baris skeleton saat loading awal. */
const SKELETON_ROWS = 8;
/** Dialog form create/edit customer. */
const showFormModal = ref(false);
/** Mode form modal: create | edit. */
const formModalMode = ref('create');
/** ID pelanggan untuk mode edit (null = create). */
const formModalCustomerId = ref(null);
/** Key remount form di modal. */
const formModalKey = ref(0);
/** Ref form di dalam modal. */
const formModalRef = ref(null);
/** Loading tombol Save di footer modal. */
const formModalSaving = ref(false);
/** Dialog form create order. */
const showOrderModal = ref(false);
/** Customer id untuk preselect order (null = pilih manual). */
const orderModalCustomerId = ref(null);
/** Key remount form order. */
const orderModalKey = ref(0);
/** Ref form order di modal. */
const orderModalRef = ref(null);
/** Loading tombol simpan order. */
const orderModalSaving = ref(false);
/** Dialog sukses setelah simpan. */
const showSuccessModal = ref(false);
/** Mode operasi terakhir untuk teks modal sukses. */
const successMode = ref('create');
/** Ringkasan data yang baru disimpan (untuk modal sukses). */
const successInfo = ref(null);
/** Dialog konfirmasi hapus. */
const showDeleteModal = ref(false);
/** Baris pelanggan yang akan dihapus. */
const deleteTarget = ref(null);
/** Loading tombol hapus. */
const deleteSaving = ref(false);
/** Drawer filter kanan. */
const filterDrawerVisible = ref(false);
/** Baris pelanggan halaman ini. */
const rows = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword di input. */
const keyword = ref('');
/** Keyword yang diterapkan ke API + highlight. */
const appliedKeyword = ref('');
/** Filter status (null = all) — diterapkan. */
const filterStatus = ref(null);
/** Filter verified (null = all) — diterapkan. */
const filterVerified = ref(null);
/** Filter negara — diterapkan. */
const filterCountry = ref(null);
/** Filter rating — diterapkan. */
const filterRating = ref(null);
/** Draft filter di drawer. */
const draftStatus = ref(null);
/** Draft verified di drawer. */
const draftVerified = ref(null);
/** Draft negara di drawer. */
const draftCountry = ref(null);
/** Draft rating di drawer. */
const draftRating = ref(null);
/** Kolom sort server-side (default nama). */
const sortField = ref('name');
/** Arah sort PrimeVue: 1 = asc, -1 = desc. */
const sortOrder = ref(1);

/** Sorting diaktifkan dari Konfigurasi Tampilan. */
const sortColumnsEnabled = computed(() => tableStyle.value.sortEnabled !== false);

/** Ref popup menu baris. */
const rowMenuRef = ref(null);
/** Item menu baris aktif. */
const rowMenuItems = ref([]);
/** Baris yang sedang dibuka menunya. */
const menuRow = ref(null);

/** Opsi status filter (LEAD = PROSPECT di API). */
const statusOptions = [
  { label: 'All Statuses', value: null },
  { label: 'ACTIVE', value: 'ACTIVE' },
  { label: 'LEAD', value: 'LEAD' },
  { label: 'INACTIVE', value: 'INACTIVE' },
  { label: 'BLOCKED', value: 'BLOCKED' },
];

/** Opsi verified. */
const verifiedOptions = [
  { label: 'All', value: null },
  { label: 'Verified', value: true },
  { label: 'Unverified', value: false },
];

/** Opsi rating. */
const ratingOptions = [
  { label: 'All Ratings', value: null },
  { label: '5 Stars', value: 5 },
  { label: '4 Stars', value: 4 },
  { label: '3 Stars', value: 3 },
  { label: '2 Stars', value: 2 },
  { label: '1 Star', value: 1 },
];

/** Opsi negara dari stats + All. */
const countryOptions = computed(() => {
  const list = Array.isArray(props.stats?.countries) ? props.stats.countries : [];
  return [{ label: 'All Countries', value: null }, ...list.map((c) => ({ label: c, value: c }))];
});

/** Boleh tambah pelanggan. */
const canInsert = computed(() => can('customer_insert'));

/** Ada filter non-default yang aktif. */
const hasActiveFilters = computed(
  () =>
    filterStatus.value != null
    || filterVerified.value != null
    || filterCountry.value != null
    || filterRating.value != null,
);

/** Ada pencarian atau filter yang membatasi hasil. */
const hasSearchOrFilter = computed(
  () => !!appliedKeyword.value || hasActiveFilters.value,
);

/** Judul state kosong — bedakan pencarian vs benar-benar kosong. */
const emptyTitle = computed(() =>
  hasSearchOrFilter.value
    ? 'Tidak ada pelanggan yang cocok'
    : 'Belum ada pelanggan',
);

/** Penjelasan state kosong untuk pengguna awam. */
const emptyDescription = computed(() => {
  if (appliedKeyword.value && hasActiveFilters.value) {
    return 'Tidak ditemukan pelanggan untuk kata kunci dan filter yang dipilih. Coba ubah pencarian atau reset filter.';
  }
  if (appliedKeyword.value) {
    return `Tidak ada hasil untuk “${appliedKeyword.value}”. Coba kata kunci lain, atau hapus pencarian dengan tombol ×.`;
  }
  if (hasActiveFilters.value) {
    return 'Filter yang aktif tidak menemukan pelanggan. Ubah kriteria di panel Filter, atau reset untuk menampilkan semua data.';
  }
  return 'Anda belum menambahkan data pelanggan. Tambah pelanggan baru untuk mulai mengelola daftar dan pesanan.';
});

/** Skeleton hanya muat pertama (sebelum pernah dapat respons), bukan cari/filter/clear. */
const showTableSkeleton = computed(
  () => loading.value && rows.value.length === 0 && !hasLoadedOnce.value,
);

/** Soft-refresh: data/empty lama tetap tampil dengan opacity. */
const isSoftRefreshing = computed(() => loading.value && hasLoadedOnce.value);
const tableWrapperClass = computed(() => [
  'drc-table-wrap',
  'app-table-wrapper',
  !tableStyle.value.verticalBorder ? 'app-table--no-vertical' : '',
  !tableStyle.value.sortEnabled ? 'app-table--sort-disabled' : '',
  !tableStyle.value.rowHover ? 'app-table--no-row-hover' : '',
  tableStyle.value.fontSize ? 'app-table--custom-font' : '',
]);

/** CSS vars tabel dari Konfigurasi Tampilan. */
const tableWrapperStyle = computed(() => {
  const style = {
    '--fw-table-header-bg': tableStyle.value.headerBg,
    '--fw-table-row-height': tableStyle.value.rowHeight,
  };
  if (tableStyle.value.headerBgDark) {
    style['--fw-table-header-bg-dark'] = tableStyle.value.headerBgDark;
  }
  if (tableStyle.value.fontSize) {
    style['--fw-table-font-size'] = tableStyle.value.fontSize;
  }
  return style;
});

/** Flag emoji sederhana per nama negara. */
function countryFlag(country) {
  const map = {
    Indonesia: '🇮🇩',
    Singapore: '🇸🇬',
    Malaysia: '🇲🇾',
    Thailand: '🇹🇭',
    'United States': '🇺🇸',
    USA: '🇺🇸',
    Japan: '🇯🇵',
    Australia: '🇦🇺',
  };
  return map[String(country ?? '')] || '🏳️';
}

/** Teks lokasi "City, Country". */
function locationText(row) {
  const city = String(row?.city ?? '').trim();
  const country = String(row?.country ?? '').trim();
  if (city && country) return `${city}, ${country}`;
  return city || country || '—';
}

/** Nomor baris 1-based (offset halaman). */
function rowNumber(index) {
  return first.value + index + 1;
}

/** Muat daftar pelanggan dari API (soft-refresh: baris lama tetap tampil sampai respons tiba). */
async function loadRows() {
  loading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'customer', 'list', {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
      status: filterStatus.value ?? '',
      verified: filterVerified.value === null ? '' : filterVerified.value,
      country: filterCountry.value ?? '',
      rating: filterRating.value ?? '',
      sortField: sortField.value || 'name',
      sortOrder: sortOrder.value ?? 1,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    rows.value = [];
    total.value = 0;
    toast.error(formatUserFacingError(e));
  } finally {
    loading.value = false;
    hasLoadedOnce.value = true;
  }
}

/** Terapkan keyword + reset ke halaman 1. */
function applySearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadRows();
}

/** Hapus keyword di input + terapkan ulang bila sebelumnya aktif. */
function clearKeyword() {
  keyword.value = '';
  if (appliedKeyword.value) {
    appliedKeyword.value = '';
    first.value = 0;
    void loadRows();
  }
}

/** Event Paginator. */
function onPage(event) {
  onPaginatorPage(event);
  void loadRows();
}

/** Sort server-side dari header kolom. */
function onSort(event) {
  sortField.value = event.sortField || 'name';
  sortOrder.value = event.sortOrder == null || event.sortOrder === 0 ? 1 : event.sortOrder;
  first.value = 0;
  void loadRows();
}

/** Refresh list + minta parent muat ulang KPI. */
async function handleRefresh() {
  appliedKeyword.value = keyword.value.trim();
  emit('refresh-stats');
  await loadRows();
}

/** Escape nilai CSV. */
function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** Export CSV baris yang sedang tampil. */
function handleExport() {
  if (rows.value.length === 0) {
    toast.info('Tidak ada data untuk diekspor.');
    return;
  }
  const headers = [
    'code',
    'name',
    'company',
    'city',
    'country',
    'email',
    'phone',
    'status',
    'verified',
    'total_spent',
    'rating',
    'last_order_date',
  ];
  const lines = [headers.join(',')];
  for (const r of rows.value) {
    lines.push(headers.map((h) => csvEscape(r[h])).join(','));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `customers-page-${Math.floor(first.value / limit.value) + 1}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  toast.success('Export CSV siap diunduh.');
}

/** Buka drawer filter (salin draft dari filter aktif). */
function openFilterDrawer() {
  draftStatus.value = filterStatus.value;
  draftVerified.value = filterVerified.value;
  draftCountry.value = filterCountry.value;
  draftRating.value = filterRating.value;
  filterDrawerVisible.value = true;
}

/** Terapkan draft filter lalu muat ulang. */
function applyDraftFilters() {
  filterStatus.value = draftStatus.value;
  filterVerified.value = draftVerified.value;
  filterCountry.value = draftCountry.value;
  filterRating.value = draftRating.value;
  first.value = 0;
  filterDrawerVisible.value = false;
  void loadRows();
}

/** Reset semua filter (draft + aktif). */
function resetFilters() {
  draftStatus.value = null;
  draftVerified.value = null;
  draftCountry.value = null;
  draftRating.value = null;
  filterStatus.value = null;
  filterVerified.value = null;
  filterCountry.value = null;
  filterRating.value = null;
  first.value = 0;
  filterDrawerVisible.value = false;
  void loadRows();
}

/** Buka menu aksi baris. */
function openRowMenu(event, row) {
  menuRow.value = row;
  const items = [];
  items.push({
    label: 'View',
    icon: 'pi pi-eye',
    command: () => emit('view', row.id),
  });
  if (can('customer_update')) {
    items.push({
      label: 'Edit',
      icon: 'pi pi-pencil',
      command: () => openEditModal(row.id),
    });
  }
  if (can('order_insert')) {
    items.push({
      label: 'Tambah Pesanan',
      icon: 'pi pi-plus',
      command: () => openOrderCreateModal(row.id),
    });
  }
  if (can('customer_delete')) {
    items.push({ separator: true });
    items.push({
      label: 'Delete',
      icon: 'pi pi-trash',
      class: 'text-red-500',
      command: () => openDeleteModal(row),
    });
  }
  rowMenuItems.value = items;
  rowMenuRef.value?.toggle(event);
}

/** Buka modal konfirmasi hapus. */
function openDeleteModal(row) {
  deleteTarget.value = row;
  showDeleteModal.value = true;
}

/** Tutup modal hapus. */
function closeDeleteModal() {
  if (deleteSaving.value) return;
  showDeleteModal.value = false;
  deleteTarget.value = null;
}

/** Hapus pelanggan setelah konfirmasi modal. */
async function confirmDelete() {
  const row = deleteTarget.value;
  if (!row?.id) return;
  deleteSaving.value = true;
  try {
    await module(MODULE_ID, 'customer', 'delete', { id: row.id });
    showDeleteModal.value = false;
    deleteTarget.value = null;
    toast.success('Pelanggan berhasil dihapus.');
    emit('refresh-stats');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    deleteSaving.value = false;
  }
}

/** Enter di search. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applySearch();
}

/** Buka modal tambah pelanggan. */
function openCreateModal() {
  formModalMode.value = 'create';
  formModalCustomerId.value = null;
  formModalKey.value += 1;
  showFormModal.value = true;
}

/** Buka modal ubah pelanggan (dari aksi baris). */
function openEditModal(id) {
  const targetId = Number(id);
  if (!targetId) return;
  formModalMode.value = 'edit';
  formModalCustomerId.value = targetId;
  formModalKey.value += 1;
  showFormModal.value = true;
}

/** Tutup modal form. */
function closeFormModal() {
  showFormModal.value = false;
  formModalCustomerId.value = null;
}

/** Simpan draft dari footer modal (hanya create). */
function saveFormDraft() {
  if (formModalMode.value !== 'create') return;
  formModalRef.value?.saveDraft?.();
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

/** Setelah simpan sukses: tutup form, tampilkan modal sukses, refresh list. */
async function onFormSaved(payload) {
  /** ID + label dari form (atau angka legacy). */
  const info = payload && typeof payload === 'object'
    ? payload
    : { id: payload, name: '', code: '' };
  successMode.value = formModalMode.value;
  successInfo.value = {
    id: Number(info.id) || formModalCustomerId.value || null,
    name: info.name || '',
    code: info.code || '',
  };
  showFormModal.value = false;
  formModalCustomerId.value = null;
  showSuccessModal.value = true;
  emit('refresh-stats');
  if (successMode.value === 'create') first.value = 0;
  await loadRows();
}

/** Tutup modal sukses. */
function closeSuccessModal() {
  showSuccessModal.value = false;
  successInfo.value = null;
}

/** Dari modal sukses: buka detail pelanggan. */
function viewSavedCustomer() {
  const id = successInfo.value?.id;
  closeSuccessModal();
  if (id) emit('view', id);
}

/** Buka modal tambah pesanan (dari aksi baris). */
function openOrderCreateModal(customerId) {
  orderModalCustomerId.value = Number(customerId) || null;
  orderModalKey.value += 1;
  showOrderModal.value = true;
}

/** Tutup modal form order. */
function closeOrderModal() {
  showOrderModal.value = false;
  orderModalCustomerId.value = null;
}

/** Simpan draft order dari footer modal. */
function saveOrderDraft() {
  orderModalRef.value?.saveDraft?.();
}

/** Simpan order dari footer modal. */
async function saveOrderForm() {
  orderModalSaving.value = true;
  try {
    await orderModalRef.value?.handleSave?.();
  } finally {
    orderModalSaving.value = false;
  }
}

/** Setelah simpan order: tutup modal, refresh list/KPI, opsional buka detail. */
async function onOrderFormSaved(payload) {
  showOrderModal.value = false;
  orderModalCustomerId.value = null;
  emit('refresh-stats');
  await loadRows();
  const cid = Number(payload?.customer_id);
  if (cid) emit('view', cid);
}

/** Judul header modal form. */
const formModalTitle = computed(() => (
  formModalMode.value === 'edit' ? 'Ubah Data Pelanggan' : 'Tambah Data Baru'
));

/** Subjudul header modal form. */
const formModalSubtitle = computed(() => (
  formModalMode.value === 'edit'
    ? 'Perbarui data pelanggan yang dipilih'
    : 'Lengkapi formulir untuk menambahkan pelanggan'
));

/** Ikon header modal form. */
const formModalIcon = computed(() => (
  formModalMode.value === 'edit' ? 'pi pi-user-edit' : 'pi pi-plus'
));

/** Label tombol simpan di footer modal. */
const formModalSaveLabel = computed(() => (
  formModalMode.value === 'edit' ? 'Perbarui Data' : 'Simpan Data'
));

/** Teks utama modal sukses. */
const successTitleText = computed(() => (
  successMode.value === 'edit' ? 'Data berhasil diperbarui' : 'Data berhasil disimpan'
));

/** Teks pendukung modal sukses. */
const successBodyText = computed(() => (
  successMode.value === 'edit'
    ? 'Perubahan pelanggan sudah tersimpan dan tampil di daftar.'
    : 'Pelanggan baru telah ditambahkan dan siap digunakan di daftar.'
));

onMounted(() => {
  void loadRows();
});

defineExpose({ reload: loadRows });
</script>

<template>
  <div class="drc-list-root">
    <div class="drc-shell">
      <header class="drc-shell-header">
        <div class="drc-shell-header-text min-w-0">
          <h1 class="drc-page-title">
            <i class="ti ti-users" aria-hidden="true"></i>
            <span>Customer Management</span>
          </h1>
          <p class="drc-page-subtitle">Manage your customers and monitor their order activity.</p>
        </div>
        <div class="drc-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button
            v-if="canInsert"
            label="Add Customer"
            icon="pi pi-plus"
            size="small"
            @click="openCreateModal"
          />
        </div>
      </header>

      <div class="drc-shell-body">
        <RefCustomerKpiCards
          :stats="stats"
          :format-number="formatNumber"
          :format-currency="formatCurrency"
        />

        <div class="drc-card drc-table-panel overflow-hidden">
          <div class="drc-toolbar px-3 py-2">
            <AppTableSearchBar
              :loading="loading"
              :show-search="false"
              :has-active-filters="hasActiveFilters"
              :filter-panel-visible="filterDrawerVisible"
              @filter="openFilterDrawer"
            >
              <template #search>
                <IconField class="drc-toolbar-search drc-search-field">
                  <InputIcon class="pi pi-search" />
                  <InputText
                    v-model="keyword"
                    class="w-full"
                    placeholder="Search customer, code, company..."
                    size="small"
                    @keydown="onSearchKeydown"
                  />
                  <InputIcon
                    v-if="keyword"
                    class="pi pi-times drc-search-clear"
                    role="button"
                    tabindex="0"
                    aria-label="Clear keyword"
                    @click="clearKeyword"
                    @keydown.enter.prevent="clearKeyword"
                  />
                </IconField>
              </template>
              <template #actions>
                <Button
                  label="Export"
                  icon="pi pi-download"
                  severity="secondary"
                  outlined
                  size="small"
                  @click="handleExport"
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
              </template>
            </AppTableSearchBar>
          </div>

          <div :class="tableWrapperClass" :style="tableWrapperStyle">
            <DataTable
              :value="rows"
              :loading="showTableSkeleton"
              data-key="id"
              lazy
              removable-sort
              :sort-field="sortField"
              :sort-order="sortOrder"
              scrollable
              scroll-height="flex"
              :striped-rows="tableStyle.striped !== false"
              :row-hover="tableStyle.rowHover !== false"
              :show-gridlines="!!tableStyle.verticalBorder"
              class="drc-table p-datatable-sm"
              :class="{ 'drc-table--refreshing': isSoftRefreshing }"
              @sort="onSort"
              @row-dblclick="(e) => emit('view', e.data.id)"
            >
              <Column
                header="No."
                style="width: 3rem"
                header-class="text-center"
                body-class="text-center text-color-secondary"
              >
                <template #body="{ index }">
                  {{ rowNumber(index) }}
                </template>
              </Column>
              <Column
                field="name"
                header="Customer"
                style="min-width: 12rem"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  <button
                    type="button"
                    class="drc-customer-cell"
                    @click="emit('view', data.id)"
                  >
                    <Avatar
                      :image="data.avatar_url || undefined"
                      :label="data.avatar_url ? undefined : (data.name || '?').slice(0, 1)"
                      shape="circle"
                      size="normal"
                      class="drc-row-avatar"
                    />
                    <span class="min-w-0 text-left">
                      <span class="font-semibold block white-space-nowrap overflow-hidden text-overflow-ellipsis">
                        <RefHighlightText :text="data.name" :keyword="appliedKeyword" />
                      </span>
                      <span class="drc-row-sub text-color-secondary">
                        <RefHighlightText
                          class="drc-mono drc-mono--bold"
                          :text="data.code"
                          :keyword="appliedKeyword"
                        />
                      </span>
                    </span>
                  </button>
                </template>
              </Column>
              <Column
                field="company"
                header="Company"
                style="min-width: 9rem"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  <RefHighlightText :text="data.company || '—'" :keyword="appliedKeyword" />
                </template>
              </Column>
              <Column header="Location" style="min-width: 9rem">
                <template #body="{ data }">
                  <span class="inline-flex align-items-center gap-1">
                    <span aria-hidden="true">{{ countryFlag(data.country) }}</span>
                    <span>{{ locationText(data) }}</span>
                  </span>
                </template>
              </Column>
              <Column header="Contact" style="min-width: 10rem">
                <template #body="{ data }">
                  <div class="flex flex-column drc-row-contact">
                    <span>{{ data.email || '—' }}</span>
                    <span class="text-color-secondary drc-mono">{{ data.phone || '—' }}</span>
                  </div>
                </template>
              </Column>
              <Column
                field="status"
                header="Status"
                style="min-width: 6rem"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  <RefStatusTag :status="data.status" kind="customer" />
                </template>
              </Column>
              <Column
                field="verified"
                header="Verified"
                style="width: 4.5rem"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  <RefVerifiedMark :verified="!!data.verified" />
                </template>
              </Column>
              <Column
                field="total_spent"
                header="Total Spent"
                style="min-width: 7.5rem"
                header-class="text-right"
                body-class="drc-cell-amount text-right"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  <span class="drc-mono drc-mono--bold">{{ formatCurrency(data.total_spent ?? 0) }}</span>
                </template>
              </Column>
              <Column
                field="rating"
                header="Rating"
                style="min-width: 6.5rem"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  <RefStarRating :model-value="data.rating" />
                </template>
              </Column>
              <Column
                field="last_order_date"
                header="Last Order"
                style="min-width: 7rem"
                :sortable="sortColumnsEnabled"
              >
                <template #body="{ data }">
                  {{ data.last_order_date ? formatDate(data.last_order_date) : '—' }}
                </template>
              </Column>
              <Column header="" style="width: 3rem">
                <template #body="{ data }">
                  <Button
                    icon="pi pi-ellipsis-v"
                    text
                    rounded
                    size="small"
                    severity="secondary"
                    class="drc-row-action"
                    aria-label="Actions"
                    @click="openRowMenu($event, data)"
                  />
                </template>
              </Column>
              <template #loading>
                <div class="drc-skel" role="status" aria-live="polite" aria-busy="true" aria-label="Memuat daftar pelanggan">
                  <div class="drc-skel-banner">
                    <Skeleton width="1.25rem" height="1.25rem" border-radius="999px" />
                    <div class="flex flex-column gap-1 flex-1 min-w-0">
                      <Skeleton width="12rem" height="0.85rem" />
                      <Skeleton width="18rem" height="0.65rem" />
                    </div>
                  </div>
                  <div
                    v-for="n in SKELETON_ROWS"
                    :key="'skel-' + n"
                    class="drc-skel-row"
                  >
                    <Skeleton width="1.5rem" height="0.75rem" class="drc-skel-no" />
                    <div class="drc-skel-customer">
                      <Skeleton shape="circle" size="2rem" />
                      <div class="flex flex-column gap-1 flex-1 min-w-0">
                        <Skeleton :width="n % 2 === 0 ? '72%' : '58%'" height="0.8rem" />
                        <Skeleton width="36%" height="0.6rem" />
                      </div>
                    </div>
                    <Skeleton class="drc-skel-col" :width="n % 3 === 0 ? '70%' : '85%'" height="0.75rem" />
                    <Skeleton class="drc-skel-col" width="65%" height="0.75rem" />
                    <div class="drc-skel-col flex flex-column gap-1">
                      <Skeleton width="90%" height="0.65rem" />
                      <Skeleton width="55%" height="0.55rem" />
                    </div>
                    <Skeleton class="drc-skel-col" width="4rem" height="1.25rem" border-radius="999px" />
                    <Skeleton class="drc-skel-col" shape="circle" size="1.1rem" />
                    <Skeleton class="drc-skel-col" width="4.5rem" height="0.75rem" />
                    <Skeleton class="drc-skel-col" width="5rem" height="0.75rem" />
                    <Skeleton class="drc-skel-col" width="4rem" height="0.75rem" />
                    <Skeleton class="drc-skel-action" shape="circle" size="1.5rem" />
                  </div>
                </div>
              </template>
              <template #empty>
                <div
                  class="drc-empty"
                  :class="{ 'drc-empty--filtered': hasSearchOrFilter }"
                  role="status"
                >
                  <template v-if="!hasSearchOrFilter">
                    <img
                      :src="emptyTableImg"
                      alt=""
                      class="drc-empty-illust"
                      width="280"
                      height="180"
                    />
                    <h3 class="drc-empty-title">{{ emptyTitle }}</h3>
                    <p class="drc-empty-desc">{{ emptyDescription }}</p>
                    <Button
                      v-if="canInsert"
                      label="Tambah Pelanggan"
                      icon="pi pi-plus"
                      class="drc-empty-cta"
                      @click="openCreateModal"
                    />
                    <ul class="drc-empty-hints">
                      <li v-if="canInsert">
                        <button type="button" class="drc-empty-hint" @click="openCreateModal">
                          <i class="pi pi-user-plus" aria-hidden="true" />
                          <span>Gunakan Tambah Pelanggan untuk input manual</span>
                        </button>
                      </li>
                      <li>
                        <span class="drc-empty-hint drc-empty-hint--muted">
                          <i class="pi pi-cloud-upload" aria-hidden="true" />
                          <span>Impor massal belum tersedia di modul ini</span>
                        </span>
                      </li>
                    </ul>
                  </template>
                  <template v-else>
                    <div class="drc-table-state-visual drc-table-state-visual--search" aria-hidden="true">
                      <i class="pi pi-search" />
                    </div>
                    <h3 class="drc-empty-title">{{ emptyTitle }}</h3>
                    <p class="drc-empty-desc">{{ emptyDescription }}</p>
                    <div class="drc-empty-actions flex flex-wrap justify-content-center gap-2">
                      <Button
                        v-if="appliedKeyword"
                        label="Hapus pencarian"
                        icon="pi pi-times"
                        severity="secondary"
                        outlined
                        size="small"
                        @click="clearKeyword"
                      />
                      <Button
                        v-if="hasActiveFilters"
                        label="Reset filter"
                        icon="pi pi-filter-slash"
                        severity="secondary"
                        outlined
                        size="small"
                        @click="resetFilters"
                      />
                    </div>
                  </template>
                </div>
              </template>
            </DataTable>
          </div>
        </div>
      </div>

      <footer class="drc-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          record-label="customers"
          @page="onPage"
        />
      </footer>
    </div>

    <Menu ref="rowMenuRef" :model="rowMenuItems" popup class="drc-row-menu text-sm" />

    <Drawer
      v-model:visible="filterDrawerVisible"
      position="right"
      class="drc-filter-drawer"
      :style="{ width: 'min(var(--fw-filter-panel-width, 22rem), 92vw)' }"
      :pt="{
        root: { class: 'drc-filter-drawer' },
        header: { class: 'drc-filter-drawer__header' },
        content: { class: 'drc-filter-drawer__content' },
        closeButton: { class: 'drc-filter-drawer__close' },
      }"
    >
      <template #header>
        <div class="fw-modal__heading">
          <span class="fw-modal__icon" aria-hidden="true">
            <i class="pi pi-filter" />
          </span>
          <div class="fw-modal__titles min-w-0">
            <div class="fw-modal__title">Filter Customers</div>
            <div class="fw-modal__subtitle">Saring daftar sesuai kriteria</div>
          </div>
        </div>
      </template>
      <div class="drc-filter-form flex flex-column gap-3">
        <div class="drc-field">
          <label for="drc-f-status">Status</label>
          <Select
            id="drc-f-status"
            v-model="draftStatus"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            placeholder="Status"
            fluid
            size="small"
            show-clear
          />
        </div>
        <div class="drc-field">
          <label for="drc-f-verified">Verified</label>
          <Select
            id="drc-f-verified"
            v-model="draftVerified"
            :options="verifiedOptions"
            option-label="label"
            option-value="value"
            placeholder="Verified"
            fluid
            size="small"
            show-clear
          />
        </div>
        <div class="drc-field">
          <label for="drc-f-country">Country</label>
          <Select
            id="drc-f-country"
            v-model="draftCountry"
            :options="countryOptions"
            option-label="label"
            option-value="value"
            placeholder="Country"
            fluid
            size="small"
            show-clear
          />
        </div>
        <div class="drc-field">
          <label for="drc-f-rating">Rating</label>
          <Select
            id="drc-f-rating"
            v-model="draftRating"
            :options="ratingOptions"
            option-label="label"
            option-value="value"
            placeholder="Rating"
            fluid
            size="small"
            show-clear
          />
        </div>
        <!-- Footer aksi langsung di bawah kriteria agar mudah diklik -->
        <div class="drc-filter-actions">
          <Button
            label="Reset"
            severity="secondary"
            outlined
            icon="pi pi-refresh"
            size="small"
            @click="resetFilters"
          />
          <Button
            label="Apply Filter"
            icon="pi pi-check"
            size="small"
            @click="applyDraftFilters"
          />
        </div>
      </div>
    </Drawer>

    <AppModalDialog
      v-model:visible="showFormModal"
      variant="primary"
      :icon="formModalIcon"
      :title="formModalTitle"
      :subtitle="formModalSubtitle"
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
          v-if="formModalMode === 'create'"
          label="Simpan Draft"
          icon="pi pi-save"
          severity="secondary"
          text
          size="small"
          @click="saveFormDraft"
        />
        <Button
          :label="formModalSaveLabel"
          :icon="formModalMode === 'edit' ? 'pi pi-check' : 'pi pi-save'"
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
        <p class="fw-modal-status__title">{{ successTitleText }}</p>
        <p class="fw-modal-status__text">{{ successBodyText }}</p>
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
          label="Lihat Data"
          icon="pi pi-eye"
          severity="success"
          size="small"
          @click="viewSavedCustomer"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showOrderModal"
      variant="primary"
      icon="pi pi-shopping-bag"
      title="Tambah Pesanan"
      subtitle="Lengkapi formulir untuk menambahkan pesanan"
      size="form"
      maximizable
      @hide="closeOrderModal"
    >
      <div class="module-dev-ref-customer fw-dialog-host">
        <OrderFormView
          :key="orderModalKey"
          ref="orderModalRef"
          :customer-id="orderModalCustomerId"
          embedded
          @cancel="closeOrderModal"
          @saved="onOrderFormSaved"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="closeOrderModal" />
        <Button
          label="Simpan Draft"
          icon="pi pi-save"
          severity="secondary"
          text
          size="small"
          @click="saveOrderDraft"
        />
        <Button
          label="Simpan Pesanan"
          icon="pi pi-check"
          size="small"
          :loading="orderModalSaving"
          @click="saveOrderForm"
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
        <div v-if="deleteTarget" class="fw-modal-info-box">
          <i class="pi pi-file fw-modal-info-box__icon" aria-hidden="true" />
          <div class="min-w-0">
            <div class="fw-modal-info-box__value">{{ deleteTarget.name }}</div>
            <div class="fw-modal-info-box__meta">Kode: {{ deleteTarget.code }}</div>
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
          @click="confirmDelete"
        />
      </template>
    </AppModalDialog>
  </div>
</template>
