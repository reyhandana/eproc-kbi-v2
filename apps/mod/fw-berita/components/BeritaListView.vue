<script setup>
/**
 * List Berita & pengumuman — shell, filter drawer, DataTable, form/preview/delete modal.
 */
import { computed, onMounted, ref } from 'vue';
import Avatar from 'primevue/avatar';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import Drawer from 'primevue/drawer';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Skeleton from 'primevue/skeleton';
import Tag from 'primevue/tag';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import AppTableSearchBar from '@/components/ui/AppTableSearchBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useFwTableStyle } from '@/composables/useFwTableStyle';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { formatDateParam } from '@/utils/filterPanel';
import emptyTableImg from '@/assets/fw-empty-table.png';
import {
  formatIsiHtml,
  jenisLabel,
  statusLabel,
  unwrapList,
  unwrapRecord,
} from '../helpers.js';
import BeritaFormView from './BeritaFormView.vue';
import BeritaHighlightText from './BeritaHighlightText.vue';
import BeritaModalDialog from './BeritaModalDialog.vue';
import BeritaStatusTag from './BeritaStatusTag.vue';

/** ID modul dispatcher. */
const MODULE_ID = 'fw-berita';

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
/** Style tabel dari Konfigurasi Tampilan. */
const { tableStyle } = useFwTableStyle();
/** Paginasi default dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

/** Loading tabel. */
const loading = ref(false);
/** Sudah pernah selesai muat. */
const hasLoadedOnce = ref(false);
/** Jumlah baris skeleton. */
const SKELETON_ROWS = 8;
/** Baris artikel halaman ini. */
const rows = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword di input. */
const keyword = ref('');
/** Keyword yang diterapkan ke API + highlight. */
const appliedKeyword = ref('');

/** Filter jenis — diterapkan. */
const filterJenis = ref(null);
/** Filter status — diterapkan. */
const filterStatus = ref(null);
/** Filter pin — diterapkan. */
const filterPinned = ref(null);
/** Filter tayang dari — diterapkan. */
const filterPublishedFrom = ref(null);
/** Filter tayang s/d — diterapkan. */
const filterPublishedTo = ref(null);
/** Draft filter di drawer. */
const draftJenis = ref(null);
/** Draft status di drawer. */
const draftStatus = ref(null);
/** Draft pin di drawer. */
const draftPinned = ref(null);
/** Draft tayang dari. */
const draftPublishedFrom = ref(null);
/** Draft tayang s/d. */
const draftPublishedTo = ref(null);
/** Drawer filter kanan. */
const filterDrawerVisible = ref(false);

/** Dialog form create/edit. */
const showFormModal = ref(false);
/** Mode form: create | edit. */
const formModalMode = ref('create');
/** ID artikel untuk edit. */
const formModalArticleId = ref(null);
/** Key remount form. */
const formModalKey = ref(0);
/** Ref form di modal. */
const formModalRef = ref(null);
/** Loading tombol simpan form. */
const formModalSaving = ref(false);

/** Dialog pratinjau. */
const showPreviewModal = ref(false);
/** Spinner muat pratinjau. */
const previewLoading = ref(false);
/** Record pratinjau. */
const previewArticle = ref(null);

/** Dialog konfirmasi hapus. */
const showDeleteModal = ref(false);
/** Baris yang akan dihapus. */
const deleteTarget = ref(null);
/** Loading tombol hapus. */
const deleteSaving = ref(false);

/** Ref popup menu baris. */
const rowMenuRef = ref(null);
/** Item menu baris aktif. */
const rowMenuItems = ref([]);

/** Opsi filter jenis. */
const jenisOptions = [
  { label: 'Semua jenis', value: null },
  { label: 'Berita', value: 'berita' },
  { label: 'Blog', value: 'blog' },
  { label: 'Pengumuman', value: 'pengumuman' },
];

/** Opsi filter status. */
const statusOptions = [
  { label: 'Semua status', value: null },
  { label: 'Draf', value: 'draft' },
  { label: 'Tayang', value: 'published' },
  { label: 'Diarsipkan', value: 'archived' },
];

/** Opsi filter pin. */
const pinnedOptions = [
  { label: 'Semua', value: null },
  { label: 'Disematkan', value: 1 },
  { label: 'Tidak disematkan', value: 0 },
];

/** Boleh tambah artikel. */
const canInsert = computed(() => can('data_insert'));

/** Ada filter non-default. */
const hasActiveFilters = computed(
  () =>
    Boolean(filterJenis.value)
    || Boolean(filterStatus.value)
    || filterPinned.value === 0
    || filterPinned.value === 1
    || Boolean(filterPublishedFrom.value)
    || Boolean(filterPublishedTo.value),
);

/** Ada pencarian atau filter. */
const hasSearchOrFilter = computed(
  () => !!appliedKeyword.value || hasActiveFilters.value,
);

/** Judul empty state. */
const emptyTitle = computed(() =>
  hasSearchOrFilter.value
    ? 'Tidak ada artikel yang cocok'
    : 'Belum ada artikel',
);

/** Penjelasan empty state. */
const emptyDescription = computed(() => {
  if (appliedKeyword.value && hasActiveFilters.value) {
    return 'Tidak ditemukan artikel untuk kata kunci dan filter yang dipilih. Coba ubah pencarian atau reset filter.';
  }
  if (appliedKeyword.value) {
    return `Tidak ada hasil untuk “${appliedKeyword.value}”. Coba kata kunci lain, atau hapus pencarian dengan tombol ×.`;
  }
  if (hasActiveFilters.value) {
    return 'Filter yang aktif tidak menemukan artikel. Ubah kriteria di panel Filter, atau reset untuk menampilkan semua data.';
  }
  return 'Anda belum menambahkan berita, blog, atau pengumuman. Tambah artikel baru untuk mulai mengelola publikasi.';
});

/** Skeleton hanya muat pertama. */
const showTableSkeleton = computed(
  () => loading.value && rows.value.length === 0 && !hasLoadedOnce.value,
);

/** Soft-refresh opacity. */
const isSoftRefreshing = computed(() => loading.value && hasLoadedOnce.value);

/** Kelas wrapper tabel. */
const tableWrapperClass = computed(() => [
  'fb-table-wrap',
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

/** Judul modal form. */
const formModalTitle = computed(() =>
  formModalMode.value === 'edit' ? 'Ubah artikel' : 'Artikel baru',
);

/** Subjudul modal form. */
const formModalSubtitle = computed(() =>
  formModalMode.value === 'edit'
    ? 'Perbarui isi dan jadwal tayang artikel'
    : 'Lengkapi formulir untuk menambahkan artikel',
);

/** Ikon modal form. */
const formModalIcon = computed(() =>
  formModalMode.value === 'edit' ? 'pi pi-pencil' : 'pi pi-plus',
);

/** Label tombol simpan form. */
const formModalSaveLabel = computed(() =>
  formModalMode.value === 'edit' ? 'Perbarui' : 'Simpan',
);

/** Nomor baris 1-based. */
function rowNumber(index) {
  return first.value + index + 1;
}

/** Inisial avatar pembuat. */
function creatorInitial(row) {
  const name = String(row?.pembuat_nama || row?.pembuat_username || '?').trim();
  return (name.charAt(0) || '?').toUpperCase();
}

/** Nama tampilan pembuat. */
function creatorName(row) {
  return row?.pembuat_nama || row?.pembuat_username || '—';
}

/** Nilai mulai tayang mentah. */
function publishStartRaw(row) {
  return row?.publish_start ?? row?.published_at ?? null;
}

/** Tanggal mulai tayang (DM3Y). */
function formatPublishStartDate(row) {
  const raw = publishStartRaw(row);
  if (!raw) return '';
  return formatDate(raw, 'DM3Y') || '';
}

/** Jam mulai tayang. */
function formatPublishStartTime(row) {
  const raw = publishStartRaw(row);
  if (!raw) return '';
  const jam = formatDate(raw, 'JAM');
  return jam ? String(jam).replace(':', '.') : '';
}

/** Tanggal akhir tayang. */
function formatPublishEndDate(row) {
  if (!row?.publish_end) return '';
  return formatDate(row.publish_end, 'DM3Y') || '';
}

/** Jam akhir tayang. */
function formatPublishEndTime(row) {
  if (!row?.publish_end) return '';
  const jam = formatDate(row.publish_end, 'JAM');
  return jam ? String(jam).replace(':', '.') : '';
}

/** Format datetime pratinjau. */
function formatTgl(s) {
  if (!s) return '—';
  try {
    return new Date(s).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return '—';
  }
}

/** Severity Tag jenis di pratinjau. */
function jenisSeverity(j) {
  const x = String(j ?? '').toLowerCase();
  if (x === 'pengumuman') return 'danger';
  if (x === 'blog') return 'success';
  return 'info';
}

/** Severity Tag status di pratinjau. */
function statusSeverity(st) {
  const s = String(st ?? '').toLowerCase();
  if (s === 'published') return 'success';
  if (s === 'archived') return 'secondary';
  return 'warn';
}

/** Muat daftar artikel. */
async function loadRows() {
  if (!can('data_list')) {
    rows.value = [];
    total.value = 0;
    hasLoadedOnce.value = true;
    return;
  }
  loading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const payload = {
      page,
      limit: limit.value,
      keyword: appliedKeyword.value,
    };
    if (filterJenis.value) payload.jenis = filterJenis.value;
    if (filterStatus.value) payload.status = filterStatus.value;
    if (filterPinned.value === 0 || filterPinned.value === 1) payload.pinned = filterPinned.value;
    const pubFrom = formatDateParam(filterPublishedFrom.value);
    const pubTo = formatDateParam(filterPublishedTo.value);
    if (pubFrom) payload.published_from = pubFrom;
    if (pubTo) payload.published_to = pubTo;

    const res = await module(MODULE_ID, 'data', 'list', payload);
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

/** Terapkan keyword + reset halaman. */
function applySearch() {
  appliedKeyword.value = keyword.value.trim();
  first.value = 0;
  void loadRows();
}

/** Hapus keyword. */
function clearKeyword() {
  keyword.value = '';
  if (appliedKeyword.value) {
    appliedKeyword.value = '';
    first.value = 0;
    void loadRows();
  }
}

/** Enter di search. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applySearch();
}

/** Event paginator. */
function onPage(event) {
  onPaginatorPage(event);
  void loadRows();
}

/** Refresh list. */
async function handleRefresh() {
  appliedKeyword.value = keyword.value.trim();
  await loadRows();
}

/** Buka drawer filter. */
function openFilterDrawer() {
  draftJenis.value = filterJenis.value;
  draftStatus.value = filterStatus.value;
  draftPinned.value = filterPinned.value;
  draftPublishedFrom.value = filterPublishedFrom.value;
  draftPublishedTo.value = filterPublishedTo.value;
  filterDrawerVisible.value = true;
}

/** Terapkan draft filter. */
function applyDraftFilters() {
  filterJenis.value = draftJenis.value;
  filterStatus.value = draftStatus.value;
  filterPinned.value = draftPinned.value;
  filterPublishedFrom.value = draftPublishedFrom.value;
  filterPublishedTo.value = draftPublishedTo.value;
  first.value = 0;
  filterDrawerVisible.value = false;
  void loadRows();
}

/** Reset semua filter. */
function resetFilters() {
  draftJenis.value = null;
  draftStatus.value = null;
  draftPinned.value = null;
  draftPublishedFrom.value = null;
  draftPublishedTo.value = null;
  filterJenis.value = null;
  filterStatus.value = null;
  filterPinned.value = null;
  filterPublishedFrom.value = null;
  filterPublishedTo.value = null;
  first.value = 0;
  filterDrawerVisible.value = false;
  void loadRows();
}

/** Buka menu aksi baris. */
function openRowMenu(event, row) {
  const items = [];
  if (can('data_get')) {
    items.push({
      label: 'Pratinjau',
      icon: 'pi pi-eye',
      command: () => openPreview(row),
    });
  }
  if (can('data_update')) {
    items.push({
      label: 'Ubah',
      icon: 'pi pi-pencil',
      command: () => openEditModal(row.id),
    });
  }
  if (can('data_delete')) {
    items.push({ separator: true });
    items.push({
      label: 'Hapus',
      icon: 'pi pi-trash',
      class: 'text-red-500',
      command: () => openDeleteModal(row),
    });
  }
  rowMenuItems.value = items;
  rowMenuRef.value?.toggle(event);
}

/** Buka modal create. */
function openCreateModal() {
  formModalMode.value = 'create';
  formModalArticleId.value = null;
  formModalKey.value += 1;
  showFormModal.value = true;
}

/** Buka modal edit. */
function openEditModal(id) {
  const targetId = Number(id);
  if (!targetId) return;
  formModalMode.value = 'edit';
  formModalArticleId.value = targetId;
  formModalKey.value += 1;
  showFormModal.value = true;
}

/** Tutup modal form. */
function closeFormModal() {
  showFormModal.value = false;
  formModalArticleId.value = null;
}

/** Simpan dari footer modal. */
async function saveFormArticle() {
  formModalSaving.value = true;
  try {
    await formModalRef.value?.handleSave?.();
  } finally {
    formModalSaving.value = false;
  }
}

/** Setelah simpan sukses. */
async function onFormSaved() {
  showFormModal.value = false;
  formModalArticleId.value = null;
  if (formModalMode.value === 'create') first.value = 0;
  await loadRows();
}

/** Buka pratinjau artikel. */
async function openPreview(row) {
  if (!can('data_get')) return;
  showPreviewModal.value = true;
  previewLoading.value = true;
  previewArticle.value = null;
  try {
    const res = await module(MODULE_ID, 'data', 'get', { id: row.id });
    previewArticle.value = unwrapRecord(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    showPreviewModal.value = false;
  } finally {
    previewLoading.value = false;
  }
}

/** Tutup pratinjau. */
function closePreviewModal() {
  showPreviewModal.value = false;
  previewArticle.value = null;
}

/** Dari pratinjau ke form ubah. */
function editFromPreview() {
  const row = previewArticle.value;
  if (!row?.id) return;
  closePreviewModal();
  openEditModal(row.id);
}

/** Buka modal hapus. */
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

/** Konfirmasi hapus. */
async function confirmDelete() {
  const row = deleteTarget.value;
  if (!row?.id) return;
  deleteSaving.value = true;
  try {
    await module(MODULE_ID, 'data', 'delete', { id: row.id });
    showDeleteModal.value = false;
    deleteTarget.value = null;
    toast.success('Artikel dihapus');
    await loadRows();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    deleteSaving.value = false;
  }
}

onMounted(() => {
  void loadRows();
});

defineExpose({ reload: loadRows });
</script>

<template>
  <div class="fb-list-root">
    <div class="fb-shell">
      <header class="fb-shell-header">
        <div class="fb-shell-header-text min-w-0">
          <h1 class="fb-page-title">
            <i class="pi pi-megaphone" aria-hidden="true"></i>
            <span>Berita & pengumuman</span>
          </h1>
          <p class="fb-page-subtitle">
            Kelola berita, blog, dan pengumuman untuk anggota / publikasi internal
          </p>
        </div>
        <div class="fb-shell-header-actions flex flex-wrap align-items-center gap-2">
          <Button
            v-if="canInsert"
            label="Tambah"
            icon="pi pi-plus"
            size="small"
            @click="openCreateModal"
          />
        </div>
      </header>

      <div class="fb-shell-body">
        <div v-if="!can('data_list')" class="fb-card p-4 text-color-secondary">
          Anda tidak memiliki izin untuk melihat daftar artikel.
        </div>

        <div v-else class="fb-card fb-table-panel overflow-hidden">
          <div class="fb-toolbar px-3 py-2">
            <AppTableSearchBar
              :loading="loading"
              :has-active-filters="hasActiveFilters"
              :filter-panel-visible="filterDrawerVisible"
              @search="applySearch"
              @filter="openFilterDrawer"
            >
              <template #search>
                <IconField class="fb-toolbar-search fb-search-field">
                  <InputIcon class="pi pi-search" />
                  <InputText
                    v-model="keyword"
                    class="w-full"
                    placeholder="Cari judul, ringkasan, isi…"
                    size="small"
                    @keydown="onSearchKeydown"
                  />
                  <InputIcon
                    v-if="keyword"
                    class="pi pi-times fb-search-clear"
                    role="button"
                    tabindex="0"
                    aria-label="Hapus kata kunci"
                    @click="clearKeyword"
                    @keydown.enter.prevent="clearKeyword"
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
                  aria-label="Muat ulang tabel"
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
              scrollable
              scroll-height="flex"
              :striped-rows="tableStyle.striped !== false"
              :row-hover="tableStyle.rowHover !== false"
              :show-gridlines="!!tableStyle.verticalBorder"
              class="fb-table p-datatable-sm"
              :class="{ 'fb-table--refreshing': isSoftRefreshing }"
              @row-dblclick="(e) => can('data_get') && openPreview(e.data)"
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

              <Column header="Judul Artikel" style="min-width: 16rem">
                <template #body="{ data }">
                  <button
                    v-if="can('data_get')"
                    type="button"
                    class="fb-article-cell"
                    :aria-label="`Pratinjau: ${data.judul || 'artikel'}`"
                    @click="openPreview(data)"
                  >
                    <div class="fb-article-thumb">
                      <img
                        v-if="data.gambar_url"
                        :src="data.gambar_url"
                        :alt="data.judul || 'Gambar artikel'"
                      />
                      <i v-else class="pi pi-image text-color-secondary text-xl" aria-hidden="true" />
                    </div>
                    <span class="min-w-0 flex-1">
                      <span class="fb-article-title block">
                        <BeritaHighlightText :text="data.judul || ''" :keyword="appliedKeyword" />
                      </span>
                      <span v-if="data.ringkasan" class="fb-article-summary mt-1">
                        <BeritaHighlightText :text="data.ringkasan" :keyword="appliedKeyword" />
                      </span>
                    </span>
                  </button>
                  <div v-else class="fb-article-cell" style="cursor: default">
                    <div class="fb-article-thumb">
                      <img
                        v-if="data.gambar_url"
                        :src="data.gambar_url"
                        :alt="data.judul || 'Gambar artikel'"
                      />
                      <i v-else class="pi pi-image text-color-secondary text-xl" aria-hidden="true" />
                    </div>
                    <span class="min-w-0 flex-1">
                      <span class="fb-article-title block">
                        <BeritaHighlightText :text="data.judul || ''" :keyword="appliedKeyword" />
                      </span>
                      <span v-if="data.ringkasan" class="fb-article-summary mt-1">
                        <BeritaHighlightText :text="data.ringkasan" :keyword="appliedKeyword" />
                      </span>
                    </span>
                  </div>
                </template>
              </Column>

              <Column header="Jenis" style="width: 8rem">
                <template #body="{ data }">
                  <BeritaStatusTag :value="data.jenis" kind="jenis" />
                </template>
              </Column>

              <Column header="Status" style="width: 7.5rem">
                <template #body="{ data }">
                  <BeritaStatusTag :value="data.status" kind="status" />
                </template>
              </Column>

              <Column header="Semat" style="width: 4rem" header-class="text-center" body-class="text-center">
                <template #body="{ data }">
                  <i
                    v-if="data.pinned"
                    class="pi pi-star-fill text-primary text-lg"
                    aria-label="Disematkan"
                  />
                  <i
                    v-else
                    class="pi pi-star text-color-secondary text-lg"
                    aria-label="Tidak disematkan"
                  />
                </template>
              </Column>

              <Column header="Mulai tayang" style="width: 7.5rem">
                <template #body="{ data }">
                  <div
                    v-if="formatPublishStartDate(data)"
                    class="flex flex-column text-sm text-color-secondary line-height-3"
                  >
                    <span>{{ formatPublishStartDate(data) }}</span>
                    <span v-if="formatPublishStartTime(data)">{{ formatPublishStartTime(data) }}</span>
                  </div>
                  <span v-else class="text-color-secondary">—</span>
                </template>
              </Column>

              <Column header="Akhir tayang" style="width: 7.5rem">
                <template #body="{ data }">
                  <div
                    v-if="formatPublishEndDate(data)"
                    class="flex flex-column text-sm text-color-secondary line-height-3"
                  >
                    <span>{{ formatPublishEndDate(data) }}</span>
                    <span v-if="formatPublishEndTime(data)">{{ formatPublishEndTime(data) }}</span>
                  </div>
                  <span v-else class="text-color-secondary">—</span>
                </template>
              </Column>

              <Column header="Pembuat" style="min-width: 9rem">
                <template #body="{ data }">
                  <div class="flex align-items-center gap-2 min-w-0">
                    <Avatar
                      :label="creatorInitial(data)"
                      shape="circle"
                      size="small"
                      class="fb-creator-avatar shrink-0"
                    />
                    <span class="text-sm white-space-nowrap text-overflow-ellipsis overflow-hidden">
                      {{ creatorName(data) }}
                    </span>
                  </div>
                </template>
              </Column>

              <Column header="" style="width: 3.25rem" body-class="text-center">
                <template #body="{ data }">
                  <Button
                    icon="pi pi-ellipsis-v"
                    severity="secondary"
                    text
                    rounded
                    size="small"
                    class="fb-row-action"
                    aria-label="Menu aksi baris"
                    @click="openRowMenu($event, data)"
                  />
                </template>
              </Column>

              <template #loading>
                <div class="fb-skel">
                  <div
                    v-for="n in SKELETON_ROWS"
                    :key="n"
                    class="fb-skel-row fb-skel-row-berita"
                  >
                    <Skeleton class="fb-skel-col fb-skel-no" width="1.5rem" height="0.75rem" />
                    <div class="fb-skel-customer">
                      <Skeleton shape="circle" size="2.5rem" />
                      <div class="flex flex-column gap-1 flex-1 min-w-0">
                        <Skeleton width="70%" height="0.75rem" />
                        <Skeleton width="90%" height="0.6rem" />
                      </div>
                    </div>
                    <Skeleton class="fb-skel-col" width="4rem" height="1.25rem" border-radius="999px" />
                    <Skeleton class="fb-skel-col" width="4rem" height="1.25rem" border-radius="999px" />
                    <Skeleton class="fb-skel-col" shape="circle" size="1.1rem" />
                    <Skeleton class="fb-skel-col" width="4.5rem" height="0.75rem" />
                    <Skeleton class="fb-skel-col" width="4.5rem" height="0.75rem" />
                    <Skeleton class="fb-skel-col" width="5rem" height="0.75rem" />
                    <Skeleton class="fb-skel-action" shape="circle" size="1.5rem" />
                  </div>
                </div>
              </template>

              <template #empty>
                <div
                  class="fb-empty"
                  :class="{ 'fb-empty--filtered': hasSearchOrFilter }"
                  role="status"
                >
                  <template v-if="!hasSearchOrFilter">
                    <img
                      :src="emptyTableImg"
                      alt=""
                      class="fb-empty-illust"
                      width="280"
                      height="180"
                    />
                    <h3 class="fb-empty-title">{{ emptyTitle }}</h3>
                    <p class="fb-empty-desc">{{ emptyDescription }}</p>
                    <Button
                      v-if="canInsert"
                      label="Tambah artikel"
                      icon="pi pi-plus"
                      class="fb-empty-cta"
                      @click="openCreateModal"
                    />
                  </template>
                  <template v-else>
                    <div class="fb-table-state-visual fb-table-state-visual--search" aria-hidden="true">
                      <i class="pi pi-search" />
                    </div>
                    <h3 class="fb-empty-title">{{ emptyTitle }}</h3>
                    <p class="fb-empty-desc">{{ emptyDescription }}</p>
                    <div class="fb-empty-actions flex flex-wrap justify-content-center gap-2">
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

      <footer v-if="can('data_list')" class="fb-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          record-label="artikel"
          rows-dropdown-input-id="fw-berita-page-size"
          @page="onPage"
        />
      </footer>
    </div>

    <Menu ref="rowMenuRef" :model="rowMenuItems" popup class="fb-row-menu text-sm" />

    <Drawer
      v-model:visible="filterDrawerVisible"
      position="right"
      class="fb-filter-drawer"
      :style="{ width: 'min(var(--fw-filter-panel-width, 22rem), 92vw)' }"
      :pt="{
        root: { class: 'fb-filter-drawer' },
        header: { class: 'fb-filter-drawer__header' },
        content: { class: 'fb-filter-drawer__content' },
        closeButton: { class: 'fb-filter-drawer__close' },
      }"
    >
      <template #header>
        <div class="fb-modal__heading">
          <span class="fb-modal__icon" aria-hidden="true">
            <i class="pi pi-filter" />
          </span>
          <div class="fb-modal__titles min-w-0">
            <div class="fb-modal__title">Filter artikel</div>
            <div class="fb-modal__subtitle">Saring daftar sesuai kriteria</div>
          </div>
        </div>
      </template>
      <div class="fb-filter-form flex flex-column gap-3">
        <div class="fb-field">
          <label for="fb-f-jenis">Jenis</label>
          <Select
            id="fb-f-jenis"
            v-model="draftJenis"
            :options="jenisOptions"
            option-label="label"
            option-value="value"
            placeholder="Semua jenis"
            fluid
            size="small"
            show-clear
          />
        </div>
        <div class="fb-field">
          <label for="fb-f-status">Status</label>
          <Select
            id="fb-f-status"
            v-model="draftStatus"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            placeholder="Semua status"
            fluid
            size="small"
            show-clear
          />
        </div>
        <div class="fb-field">
          <label for="fb-f-pinned">Pin</label>
          <Select
            id="fb-f-pinned"
            v-model="draftPinned"
            :options="pinnedOptions"
            option-label="label"
            option-value="value"
            placeholder="Semua"
            fluid
            size="small"
            show-clear
          />
        </div>
        <div class="fb-field">
          <label for="fb-f-pub-from">Tayang dari</label>
          <DatePicker
            id="fb-f-pub-from"
            v-model="draftPublishedFrom"
            date-format="dd/mm/yy"
            size="small"
            show-clear
            fluid
          />
        </div>
        <div class="fb-field">
          <label for="fb-f-pub-to">Tayang s/d</label>
          <DatePicker
            id="fb-f-pub-to"
            v-model="draftPublishedTo"
            date-format="dd/mm/yy"
            size="small"
            show-clear
            fluid
          />
        </div>
        <div class="fb-filter-actions">
          <Button
            label="Reset"
            severity="secondary"
            outlined
            icon="pi pi-refresh"
            size="small"
            @click="resetFilters"
          />
          <Button
            label="Terapkan"
            icon="pi pi-check"
            size="small"
            @click="applyDraftFilters"
          />
        </div>
      </div>
    </Drawer>

    <BeritaModalDialog
      v-model:visible="showFormModal"
      variant="primary"
      :icon="formModalIcon"
      :title="formModalTitle"
      :subtitle="formModalSubtitle"
      width="min(52rem, 96vw)"
      maximizable
      dialog-class="fb-modal--form"
      @hide="closeFormModal"
    >
      <div class="module-fw-berita fb-dialog-host">
        <BeritaFormView
          :key="formModalKey"
          ref="formModalRef"
          :article-id="formModalArticleId"
          :mode="formModalMode"
          @cancel="closeFormModal"
          @saved="onFormSaved"
        />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="closeFormModal" />
        <Button
          :label="formModalSaveLabel"
          :icon="formModalMode === 'edit' ? 'pi pi-check' : 'pi pi-save'"
          size="small"
          :loading="formModalSaving"
          @click="saveFormArticle"
        />
      </template>
    </BeritaModalDialog>

    <BeritaModalDialog
      v-model:visible="showPreviewModal"
      variant="info"
      icon="pi pi-eye"
      title="Pratinjau artikel"
      subtitle="Tampilan ringkas sebelum diubah atau ditayangkan"
      width="min(44rem, 96vw)"
      maximizable
      @hide="closePreviewModal"
    >
      <div v-if="previewLoading" class="flex justify-content-center py-6">
        <ProgressSpinner style="width: 2.5rem; height: 2.5rem" stroke-width="4" />
      </div>
      <div v-else-if="previewArticle" class="flex flex-column gap-0">
        <div class="flex flex-wrap align-items-center gap-2 mb-3">
          <Tag
            :value="jenisLabel(previewArticle.jenis)"
            class="text-xs"
            :severity="jenisSeverity(previewArticle.jenis)"
          />
          <Tag
            :value="statusLabel(previewArticle.status)"
            class="text-xs"
            :severity="statusSeverity(previewArticle.status)"
          />
          <Tag
            v-if="previewArticle.pinned"
            value="Disematkan"
            icon="pi pi-star-fill"
            class="text-xs"
            severity="warn"
          />
        </div>
        <h2 class="m-0 text-xl font-semibold line-height-3">
          {{ previewArticle.judul }}
        </h2>
        <div class="flex flex-column gap-1 mt-3 text-sm text-color-secondary">
          <div>
            <span class="font-medium text-color">Pembuat:</span>
            {{ previewArticle.pembuat_nama || previewArticle.pembuat_username || '—' }}
          </div>
          <div v-if="previewArticle.slug">
            <span class="font-medium text-color">Slug:</span>
            {{ previewArticle.slug }}
          </div>
          <div>
            <span class="font-medium text-color">Mulai tayang:</span>
            {{ formatTgl(previewArticle.publish_start ?? previewArticle.published_at) }}
          </div>
          <div v-if="previewArticle.publish_end">
            <span class="font-medium text-color">Akhir tayang:</span>
            {{ formatTgl(previewArticle.publish_end) }}
          </div>
        </div>
        <div
          v-if="previewArticle.gambar_url"
          class="mt-4 border-round overflow-hidden border-1 surface-border"
        >
          <img
            :src="previewArticle.gambar_url"
            :alt="previewArticle.judul || 'Gambar artikel'"
            class="w-full block"
            style="max-height: 18rem; object-fit: cover"
          />
        </div>
        <p
          v-if="previewArticle.ringkasan"
          class="mt-4 mb-0 text-base text-color-secondary font-medium line-height-3"
        >
          {{ previewArticle.ringkasan }}
        </p>
        <div
          v-if="formatIsiHtml(previewArticle.isi)"
          class="fb-preview-body mt-4 leading-relaxed"
          v-html="formatIsiHtml(previewArticle.isi)"
        />
        <p v-else class="mt-4 mb-0 text-color-secondary text-sm">Belum ada isi artikel.</p>
      </div>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined size="small" @click="closePreviewModal" />
        <Button
          v-if="can('data_update') && previewArticle"
          label="Ubah"
          icon="pi pi-pencil"
          size="small"
          @click="editFromPreview"
        />
      </template>
    </BeritaModalDialog>

    <BeritaModalDialog
      v-model:visible="showDeleteModal"
      variant="danger"
      icon="pi pi-exclamation-triangle"
      title="Hapus artikel"
      subtitle="Tindakan ini memerlukan konfirmasi Anda"
      width="min(26rem, 96vw)"
      @hide="closeDeleteModal"
    >
      <div class="fb-modal-status">
        <span class="fb-modal-status__glyph" aria-hidden="true">
          <i class="pi pi-trash" />
        </span>
        <p class="fb-modal-status__title">Yakin ingin menghapus artikel ini?</p>
        <p class="fb-modal-status__text">
          Artikel yang dihapus tidak dapat dikembalikan.
        </p>
        <div v-if="deleteTarget" class="fb-modal-info-box">
          <i class="pi pi-file fb-modal-info-box__icon" aria-hidden="true" />
          <div class="min-w-0">
            <div class="fb-modal-info-box__value">{{ deleteTarget.judul }}</div>
            <div v-if="deleteTarget.jenis" class="fb-modal-info-box__meta">
              {{ jenisLabel(deleteTarget.jenis) }}
            </div>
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
          label="Ya, Hapus"
          icon="pi pi-trash"
          severity="danger"
          size="small"
          :loading="deleteSaving"
          @click="confirmDelete"
        />
      </template>
    </BeritaModalDialog>
  </div>
</template>
