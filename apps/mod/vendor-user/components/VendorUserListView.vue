<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Select from 'primevue/select';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import RefHighlightText from './RefHighlightText.vue';
import UserAvatar from './UserAvatar.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Judul dari fw_modules.name. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul dari fw_modules.description. */
  moduleSubtitle: { type: String, default: '' },
  /** Grup menu breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  /** Label breadcrumb terakhir. */
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['add', 'edit', 'delete', 'error']);
/** Payload edit/delete: baris user + konteks nama penyedia. */
function linkPayload(vendorRow, user) {
  return {
    ...user,
    vendor_id: vendorRow.vendor_id,
    vendor_nama: vendorRow.vendor_nama,
    vendor_kode: vendorRow.vendor_kode,
    vendor_status: vendorRow.vendor_status,
  };
}

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { formatUserFacingError } = useUtils();
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris halaman. */
const rows = ref([]);
/** Total server. */
const total = ref(0);
/** Loading daftar. */
const loading = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword terapan. */
const appliedKeyword = ref('');
/** Filter peran ('' = semua). */
const filterPeran = ref('');
/** Ringkasan dari server. */
const summary = ref({ peran_counts: {}, total_pasangan: 0, total_utama: 0, total_penyedia: 0 });
/** Sort field whitelist. */
const sortField = ref('vendor_nama');
/** Sort order PrimeVue (1 asc). */
const sortOrder = ref(1);

// ============================================================
// COMPUTED
// ============================================================
/** Boleh tambah. */
const canInsert = computed(() => can('data_insert'));
/** Boleh ubah. */
const canUpdate = computed(() => can('data_update'));
/** Boleh hapus. */
const canDelete = computed(() => can('data_delete'));
/** Opsi filter peran. */
const peranSelect = [
  { label: 'Semua peran', value: '' },
  { label: 'PIC', value: 'pic' },
  { label: 'Staf', value: 'staff' },
];
/** Halaman aktif 1-based. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Jendela nomor halaman. */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = Math.max(1, pageCount.value - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris. */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
/** Opsi baris per halaman. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** KPI penyedia yang punya pasangan. */
const kpiPenyedia = computed(() => Number(summary.value.total_penyedia ?? 0));
/** KPI total pasangan. */
const kpiTotal = computed(() => Number(summary.value.total_pasangan ?? 0));
/** KPI PIC. */
const kpiPic = computed(() => Number(summary.value.peran_counts?.pic ?? 0));
/** KPI staf. */
const kpiStaff = computed(() => Number(summary.value.peran_counts?.staff ?? 0));

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar pasangan. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  if (!can('data_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  try {
    const res = await module(props.moduleId, 'data', 'list', {
      page: currentPage.value,
      limit: limit.value,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value === -1 ? 'desc' : sortField.value ? 'asc' : undefined,
      keyword: appliedKeyword.value || undefined,
      vendor_user_peran: filterPeran.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    if (res.summary) summary.value = res.summary;
    emit('error', '');
  } catch (e) {
    emit('error', formatUserFacingError(e));
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter dari halaman 1. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan kata kunci. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter = terapkan cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Urut server-side. */
function onSort(event) {
  sortField.value = event.sortField || null;
  sortOrder.value = event.sortOrder || null;
  first.value = 0;
  void loadRows();
}

/** Pindah halaman. */
function goPage(p) {
  const page = Math.min(Math.max(1, p), pageCount.value);
  first.value = (page - 1) * limit.value;
  void loadRows();
}

/** Ganti rows per page. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** Nomor urut lintas halaman. */
function rowNo(index) {
  return first.value + index + 1;
}

/** Label peran. */
function peranLabel(p) {
  return String(p).toLowerCase() === 'staff' ? 'Staf' : 'PIC';
}

onMounted(loadRows);
defineExpose({ reload: loadRows });
</script>

<template>
  <div class="eproc-master-page">
    <div class="pl-page">
      <nav v-if="breadcrumbCurrent" class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true" />
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true" />
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="pl-crumbs-sep">/</span>
        <strong>{{ breadcrumbCurrent }}</strong>
      </nav>

      <header class="pl-head">
        <div>
          <h1 class="pl-title">{{ moduleTitle }}</h1>
          <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
        </div>
        <div class="flex flex-wrap align-items-center gap-2">
          <Button
            :label="summaryToggleLabel"
            :icon="summaryToggleIcon"
            severity="secondary"
            outlined
            size="small"
            @click="toggleSummary"
          />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang daftar"
            :loading="loading"
            @click="loadRows"
          />
          <Button
            v-if="canInsert"
            label="Tambah pasangan"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            @click="emit('add')"
          />
        </div>
      </header>

      <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-building" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Penyedia</span>
            <strong class="pl-kpi-value">{{ kpiPenyedia }}</strong>
          </div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-link" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Total pasangan</span>
            <strong class="pl-kpi-value">{{ kpiTotal }}</strong>
          </div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-user" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">PIC</span>
            <strong class="pl-kpi-value">{{ kpiPic }}</strong>
          </div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-users" aria-hidden="true" /></span>
          <div>
            <span class="pl-kpi-label">Staf</span>
            <strong class="pl-kpi-value">{{ kpiStaff }}</strong>
          </div>
        </article>
      </section>

      <section class="pl-filters">
        <div class="pl-filter">
          <label for="vu-filter-peran">Peran</label>
          <Select
            id="vu-filter-peran"
            v-model="filterPeran"
            :options="peranSelect"
            option-label="label"
            option-value="value"
            placeholder="Semua peran"
            size="small"
            class="w-full"
            @change="applyFilters"
          />
        </div>
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true" />
          <input
            v-model="keyword"
            type="search"
            placeholder="Cari penyedia, pengguna, email…"
            aria-label="Cari"
            @keydown="onSearchKeydown"
          />
          <button
            v-if="keyword"
            type="button"
            class="pl-search-clear"
            aria-label="Hapus kata kunci"
            @click="clearKeyword"
          >
            <i class="pi pi-times" aria-hidden="true" />
          </button>
        </div>
        <Button label="Terapkan" icon="pi pi-filter" size="small" outlined @click="applyFilters" />
      </section>

      <section class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable
            class="pl-table"
            :value="rows"
            :loading="loading"
            data-key="vendor_id"
            lazy
            removable-sort
            :sort-field="sortField"
            :sort-order="sortOrder"
            @sort="onSort"
          >
            <Column header="#" style="width: 3rem">
              <template #body="{ index }">{{ rowNo(index) }}</template>
            </Column>
            <Column field="vendor_nama" header="Penyedia" sortable sort-field="vendor_nama">
              <template #body="{ data }">
                <strong>
                  <RefHighlightText :text="data.vendor_nama" :keyword="appliedKeyword" />
                </strong>
                <span class="vu-sub">
                  <RefHighlightText :text="data.vendor_kode" :keyword="appliedKeyword" />
                </span>
              </template>
            </Column>
            <Column header="Pengguna tertaut">
              <template #body="{ data }">
                <ul v-if="data.users?.length" class="vu-user-list">
                  <li v-for="u in data.users" :key="u.vendor_user_id" class="vu-user-li">
                    <UserAvatar :name="u.nama || u.username" size="sm" />
                    <div class="vu-user-main">
                      <div class="vu-user-line">
                        <strong class="vu-user-name">
                          <RefHighlightText :text="u.nama || u.username" :keyword="appliedKeyword" />
                        </strong>
                        <span
                          class="vu-pill"
                          :class="u.vendor_user_peran === 'staff' ? 'vu-pill--staff' : 'vu-pill--pic'"
                        >
                          {{ peranLabel(u.vendor_user_peran) }}
                        </span>
                        <span v-if="u.vendor_user_utama" class="vu-pill vu-pill--utama">Utama</span>
                      </div>
                      <span class="vu-sub vu-sub--inline">
                        <RefHighlightText :text="u.username" :keyword="appliedKeyword" />
                      </span>
                    </div>
                    <div class="pl-actions">
                      <button
                        v-if="canUpdate"
                        type="button"
                        class="pl-icon-btn"
                        aria-label="Ubah pasangan"
                        @click="emit('edit', linkPayload(data, u))"
                      >
                        <i class="pi pi-pencil" aria-hidden="true" />
                      </button>
                      <button
                        v-if="canDelete"
                        type="button"
                        class="pl-icon-btn pl-icon-btn--danger"
                        aria-label="Lepas pasangan"
                        @click="emit('delete', linkPayload(data, u))"
                      >
                        <i class="pi pi-trash" aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                </ul>
                <span v-else class="vu-sub">Belum ada pengguna</span>
              </template>
            </Column>
            <Column field="user_count" header="Jumlah" sortable sort-field="user_count" style="width: 5.5rem">
              <template #body="{ data }">{{ data.user_count ?? data.users?.length ?? 0 }}</template>
            </Column>
            <Column header="Aksi" style="width: 4.5rem">
              <template #body="{ data }">
                <div class="pl-actions">
                  <button
                    v-if="canInsert"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Tambah pengguna ke penyedia"
                    @click="emit('add', { vendor_id: data.vendor_id })"
                  >
                    <i class="pi pi-user-plus" aria-hidden="true" />
                  </button>
                </div>
              </template>
            </Column>
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico"><i class="pi pi-users" aria-hidden="true" /></span>
                <p>Belum ada penyedia dengan pengguna tertaut.</p>
              </div>
            </template>
          </DataTable>
        </div>
        <footer class="pl-pager">
          <div class="pl-pager-left">
            <span>Baris per halaman</span>
            <Select
              v-model="limit"
              :options="rowsOptions"
              size="small"
              class="pl-pager-select"
              @change="onRowsChange"
            />
            <span><strong>{{ rangeText }}</strong> dari {{ total }}</span>
          </div>
          <div class="pl-pager-right">
            <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" @click="goPage(1)">«</button>
            <button
              type="button"
              class="pl-page-btn"
              :disabled="currentPage <= 1"
              @click="goPage(currentPage - 1)"
            >
              ‹
            </button>
            <button
              v-for="p in pageNumbers"
              :key="p"
              type="button"
              class="pl-page-btn"
              :class="{ 'pl-page-btn--on': p === currentPage }"
              @click="goPage(p)"
            >
              {{ p }}
            </button>
            <button
              type="button"
              class="pl-page-btn"
              :disabled="currentPage >= pageCount"
              @click="goPage(currentPage + 1)"
            >
              ›
            </button>
            <button
              type="button"
              class="pl-page-btn"
              :disabled="currentPage >= pageCount"
              @click="goPage(pageCount)"
            >
              »
            </button>
          </div>
        </footer>
      </section>
    </div>
  </div>
</template>
