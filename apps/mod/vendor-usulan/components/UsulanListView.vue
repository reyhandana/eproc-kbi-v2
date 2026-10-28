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
import {
  canDeleteUsulan,
  canEditUsulan,
  canSubmitUsulan,
  USULAN_STATUS_ORDER,
  usulanStatusLabel,
} from './usulanStatus.js';
import UsulanStatusTag from './UsulanStatusTag.vue';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul. */
  moduleId: { type: String, required: true },
  /** Judul dari fw_modules. */
  moduleTitle: { type: String, default: '' },
  /** Subjudul. */
  moduleSubtitle: { type: String, default: '' },
  /** Breadcrumb grup. */
  breadcrumbGroup: { type: String, default: '' },
  /** Breadcrumb akhir. */
  breadcrumbCurrent: { type: String, default: '' },
  /** Gabungkan user_jabatan_id ke payload API. */
  withWorkContext: { type: Function, default: (p) => p ?? {} },
  /** Tampilkan Select jabatan. */
  needsJabatanPicker: { type: Boolean, default: false },
  /** Opsi Select jabatan. */
  jabatanSelect: { type: Array, default: () => [] },
  /** UUID jabatan aktif. */
  activeUserJabatanId: { type: String, default: '' },
});
const emit = defineEmits(['add', 'edit', 'submit', 'delete', 'error', 'jabatan-change']);

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { can } = useRbac(props.moduleId);
const { formatUserFacingError, formatDate } = useUtils();
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
const { first, limit, rowsPerPageOptions } = useFwTablePagination();

// ============================================================
// STATE
// ============================================================
/** Baris. */
const rows = ref([]);
/** Total. */
const total = ref(0);
/** Loading. */
const loading = ref(false);
/** Keyword input. */
const keyword = ref('');
/** Keyword terapan. */
const appliedKeyword = ref('');
/** Filter status. */
const filterStatus = ref('');
/** Summary. */
const summary = ref({ status_counts: {} });

// ============================================================
// COMPUTED
// ============================================================
/** Boleh tambah. */
const canInsert = computed(() => can('data_list')); // entry lewat edit module; tampilkan bila bisa list
/** Hak submit. */
const canSubmitAct = computed(() => can('usulan_submit'));
/** Hak hapus. */
const canDeleteAct = computed(() => can('usulan_delete'));
/** Opsi status. */
const statusSelect = computed(() => [
  { label: 'Semua status', value: '' },
  ...USULAN_STATUS_ORDER.map((s) => ({ label: usulanStatusLabel(s), value: s })),
]);
/** Halaman. */
const currentPage = computed(() => Math.floor(first.value / limit.value) + 1);
/** Jumlah halaman. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
/** Nomor halaman. */
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, currentPage.value - 2);
  if (start + size - 1 > pageCount.value) start = Math.max(1, pageCount.value - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang. */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${first.value + 1}–${Math.min(first.value + limit.value, total.value)}`;
});
/** Opsi baris. */
const rowsOptions = computed(() => [5, 10, ...rowsPerPageOptions.filter((n) => n >= 25 && n <= 100)]);
/** KPI. */
const counts = computed(() => summary.value.status_counts ?? {});
const kpiDraft = computed(() => Number(counts.value.draft ?? 0));
const kpiPending = computed(() => Number(counts.value.pending ?? 0));
const kpiRejected = computed(() => Number(counts.value.rejected ?? 0));
const kpiTotal = computed(() => kpiDraft.value + kpiPending.value + kpiRejected.value);

// ============================================================
// HANDLERS
// ============================================================
/** Muat daftar. */
async function loadRows() {
  appliedKeyword.value = keyword.value.trim();
  loading.value = true;
  try {
    const res = await module(
      props.moduleId,
      'data',
      'list',
      props.withWorkContext({
        page: currentPage.value,
        limit: limit.value,
        keyword: appliedKeyword.value || undefined,
        status: filterStatus.value || undefined,
      }),
    );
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

/** Terapkan filter. */
function applyFilters() {
  first.value = 0;
  void loadRows();
}

/** Bersihkan keyword. */
function clearKeyword() {
  keyword.value = '';
  applyFilters();
}

/** Enter cari. */
function onSearchKeydown(e) {
  if (e.key === 'Enter') applyFilters();
}

/** Pindah halaman. */
function goPage(p) {
  first.value = (Math.min(Math.max(1, p), pageCount.value) - 1) * limit.value;
  void loadRows();
}

/** Ganti rows. */
function onRowsChange() {
  first.value = 0;
  void loadRows();
}

/** No urut. */
function rowNo(index) {
  return first.value + index + 1;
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
            aria-label="Muat ulang"
            :loading="loading"
            @click="loadRows"
          />
          <Button
            v-if="canInsert"
            label="Usulkan penyedia"
            icon="pi pi-plus"
            size="small"
            class="pl-add"
            @click="emit('add')"
          />
        </div>
      </header>

      <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.65rem">
        <article class="pl-kpi" style="display:flex;gap:.65rem;padding:.75rem;border:1px solid var(--drc-border);border-radius:.7rem;background:var(--drc-surface)">
          <div><span class="pl-kpi-label">Total</span><strong class="pl-kpi-value">{{ kpiTotal }}</strong></div>
        </article>
        <article class="pl-kpi" style="display:flex;gap:.65rem;padding:.75rem;border:1px solid var(--drc-border);border-radius:.7rem;background:var(--drc-surface)">
          <div><span class="pl-kpi-label">Draft</span><strong class="pl-kpi-value">{{ kpiDraft }}</strong></div>
        </article>
        <article class="pl-kpi" style="display:flex;gap:.65rem;padding:.75rem;border:1px solid var(--drc-border);border-radius:.7rem;background:var(--drc-surface)">
          <div><span class="pl-kpi-label">Onboarding</span><strong class="pl-kpi-value">{{ kpiPending }}</strong></div>
        </article>
        <article class="pl-kpi" style="display:flex;gap:.65rem;padding:.75rem;border:1px solid var(--drc-border);border-radius:.7rem;background:var(--drc-surface)">
          <div><span class="pl-kpi-label">Ditolak</span><strong class="pl-kpi-value">{{ kpiRejected }}</strong></div>
        </article>
      </section>

      <section class="pl-filters">
        <div v-if="needsJabatanPicker" class="pl-filter pl-filter--jabatan">
          <label for="vu-jabatan">Jabatan aktif</label>
          <Select
            id="vu-jabatan"
            :model-value="activeUserJabatanId"
            :options="jabatanSelect"
            option-label="label"
            option-value="value"
            placeholder="Pilih jabatan…"
            size="small"
            class="w-full"
            @update:model-value="emit('jabatan-change', $event)"
          />
        </div>
        <div class="pl-filter">
          <label for="vu-st">Status</label>
          <Select
            id="vu-st"
            v-model="filterStatus"
            :options="statusSelect"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
            @change="applyFilters"
          />
        </div>
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true" />
          <input v-model="keyword" type="search" placeholder="Cari nama, kode, NPWP…" @keydown="onSearchKeydown" />
          <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus" @click="clearKeyword">
            <i class="pi pi-times" aria-hidden="true" />
          </button>
        </div>
        <Button label="Terapkan" icon="pi pi-filter" size="small" outlined @click="applyFilters" />
      </section>

      <section class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable class="pl-table" :value="rows" :loading="loading" data-key="vendor_id">
            <Column header="#" style="width: 3rem">
              <template #body="{ index }">{{ rowNo(index) }}</template>
            </Column>
            <Column header="Penyedia">
              <template #body="{ data }">
                <button type="button" class="pl-link" @click="emit('edit', data)">{{ data.vendor_nama }}</button>
                <span class="pl-sub">{{ data.vendor_kode || '—' }}</span>
                <span v-if="data.vendor_usulan_justifikasi" class="pl-sub">{{ data.vendor_usulan_justifikasi }}</span>
              </template>
            </Column>
            <Column header="Kontak PIC">
              <template #body="{ data }">
                {{ data.vendor_pic_nama || '—' }}
                <span class="pl-sub">{{ data.vendor_pic_telp || data.vendor_pic_email || '' }}</span>
              </template>
            </Column>
            <Column header="Status" style="width: 10rem">
              <template #body="{ data }"><UsulanStatusTag :status="data.vendor_status" /></template>
            </Column>
            <Column header="Diperbarui" style="width: 8rem">
              <template #body="{ data }">
                {{ data.updated_at ? formatDate(data.updated_at, 'DM3Y') : '—' }}
              </template>
            </Column>
            <Column header="Aksi" style="width: 8rem">
              <template #body="{ data }">
                <div class="pl-actions">
                  <button
                    v-if="canEditUsulan(data.vendor_status)"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Ubah"
                    @click="emit('edit', data)"
                  >
                    <i class="pi pi-pencil" aria-hidden="true" />
                  </button>
                  <button
                    v-if="canSubmitAct && canSubmitUsulan(data.vendor_status)"
                    type="button"
                    class="pl-icon-btn"
                    aria-label="Ajukan onboarding"
                    @click="emit('submit', data)"
                  >
                    <i class="pi pi-send" aria-hidden="true" />
                  </button>
                  <button
                    v-if="canDeleteAct && canDeleteUsulan(data.vendor_status)"
                    type="button"
                    class="pl-icon-btn pl-icon-btn--danger"
                    aria-label="Hapus"
                    @click="emit('delete', data)"
                  >
                    <i class="pi pi-trash" aria-hidden="true" />
                  </button>
                </div>
              </template>
            </Column>
            <template #empty>
              <div class="pl-empty"><p>Belum ada usulan penyedia.</p></div>
            </template>
          </DataTable>
        </div>
        <footer class="pl-pager">
          <div class="pl-pager-left">
            <span>Baris per halaman</span>
            <Select v-model="limit" :options="rowsOptions" size="small" class="pl-pager-select" @change="onRowsChange" />
            <span><strong>{{ rangeText }}</strong> dari {{ total }}</span>
          </div>
          <div class="pl-pager-right">
            <button type="button" class="pl-page-btn" :disabled="currentPage <= 1" @click="goPage(currentPage - 1)">‹</button>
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
            <button type="button" class="pl-page-btn" :disabled="currentPage >= pageCount" @click="goPage(currentPage + 1)">›</button>
          </div>
        </footer>
      </section>
    </div>
  </div>
</template>
