<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useRequestView } from '@/composables/useRequestView';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './request.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request';

// Dispatcher API + RBAC list + form/view anak + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('request-edit');
const { can: canView } = useRbac('request-view');
const { formatUserFacingError, formatCurrency } = useUtils();
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();
const { openRequestCreate, openRequestEdit } = useRequestEdit(MODULE_ID);
const { openRequestView } = useRequestView(MODULE_ID);

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Baris request halaman ini. */
const rowsData = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Filter status. */
const filterStatus = ref(null);
/** Filter unit. */
const filterUnit = ref('');
/** Ringkasan data_list. */
const summary = ref(null);

/** Opsi filter status. */
const statusOptions = [
  { label: 'Semua status', value: null },
  { label: 'Draf', value: 'draft' },
  { label: 'Dikirim', value: 'dikirim' },
  { label: 'Pending', value: 'pending' },
  { label: 'Disetujui', value: 'disetujui' },
  { label: 'Ditolak', value: 'ditolak' },
  { label: 'Dikembalikan', value: 'dikembalikan' },
];

/** Severity Tag per status. */
const statusSeverity = {
  draft: 'secondary',
  dikirim: 'info',
  pending: 'warn',
  disetujui: 'success',
  ditolak: 'danger',
  dikembalikan: 'contrast',
};

/** Form mandiri aktif menurut flag. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Label plan type. */
const planTypeLabel = computed(() => String(summary.value?.plan_type ?? 'none').toUpperCase());

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status bahasa Indonesia. */
function statusLabel(status) {
  const map = {
    draft: 'Draf',
    dikirim: 'Dikirim',
    pending: 'Menunggu approval',
    disetujui: 'Disetujui',
    ditolak: 'Ditolak',
    dikembalikan: 'Dikembalikan',
  };
  return map[status] || status || '—';
}

/** Format uang tampilan. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Baris masih boleh diubah di wizard. */
function rowEditable(row) {
  const s = row?.request_status;
  return s === 'draft' || s === 'dikembalikan';
}

/** Muat ringkasan + list. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat daftar request. */
async function loadList() {
  if (!can('request_list') && !can('data_list')) {
    rowsData.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'request', 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value || undefined,
      unit_id: filterUnit.value || undefined,
      request_status: filterStatus.value || undefined,
    });
    rowsData.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    if (res.summary) {
      summary.value = { ...(summary.value || {}), ...res.summary };
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter & reload dari halaman 1. */
async function applyFilter() {
  first.value = 0;
  await loadList();
}

/** Ganti halaman paginator. */
async function onPage(event) {
  onPaginatorPage(event);
  await loadList();
}

/** Refresh list setelah wizard menyimpan/mengajukan. */
function onRequestSaved() {
  loadList();
}

onMounted(() => {
  boot();
  window.addEventListener('fw:request-saved', onRequestSaved);
});

onUnmounted(() => {
  window.removeEventListener('fw:request-saved', onRequestSaved);
});
</script>

<template>
  <div class="module-request">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <EprocDomainCard
      title="Request Pengadaan"
      description="Ajukan permintaan pengadaan dan lampirkan dokumen."
      icon="ti ti-file-plus"
    >
      <template #actions>
        <Tag
          v-if="summary"
          :value="`Plan: ${planTypeLabel} · ${summary.plan_binding || 'loose'}`"
          severity="info"
        />
        <Button
          v-if="canEdit('request_insert') && standaloneActive"
          label="Buat request"
          icon="pi pi-plus"
          @click="openRequestCreate()"
        />
      </template>

      <Message v-if="summary && !standaloneActive" severity="warn" :closable="false">
        Bentuk surat tertanam belum aktif. Modul ini hanya mendukung form mandiri.
      </Message>

      <AppTable
        :items="rowsData"
        :loading="loading"
        data-key="request_id"
        :fill-viewport="false"
        class="eu-table"
      >
        <template #toolbar>
          <AppTableToolbar>
            <AppTableSearchBar
              :loading="loading"
              :show-filter="false"
              search-label="Terapkan"
              @search="applyFilter"
            >
              <template #search>
                <InputText
                  v-model="keyword"
                  placeholder="Cari judul…"
                  aria-label="Cari request"
                  @keydown.enter="applyFilter"
                />
                <InputText
                  v-model="filterUnit"
                  placeholder="Kode unit"
                  aria-label="Filter unit"
                  @keydown.enter="applyFilter"
                />
                <Select
                  v-model="filterStatus"
                  :options="statusOptions"
                  option-label="label"
                  option-value="value"
                  placeholder="Status"
                  class="w-12rem"
                />
              </template>
              <template #actions>
                <Button
                  icon="pi pi-refresh"
                  severity="secondary"
                  text
                  aria-label="Muat ulang"
                  :loading="loading"
                  @click="loadList"
                />
              </template>
            </AppTableSearchBar>
          </AppTableToolbar>
        </template>
        <template #empty>
          <div class="eu-empty">
            <img :src="emptyTableImg" alt="" />
            <span>Belum ada request.</span>
          </div>
        </template>
        <Column field="request_nomor" header="Nomor" style="width: 10rem">
          <template #body="{ data }">{{ data.request_nomor || '—' }}</template>
        </Column>
        <Column field="request_judul" header="Nama kegiatan" />
        <Column field="unit_id" header="Unit" style="width: 7rem">
          <template #body="{ data }">{{ data.unit_id || '—' }}</template>
        </Column>
        <Column field="request_hps" header="HPS" style="width: 9rem">
          <template #body="{ data }">
            <div class="eu-money">{{ money(data.request_hps) }}</div>
          </template>
        </Column>
        <Column field="request_status" header="Status" style="width: 10rem">
          <template #body="{ data }">
            <Tag
              :value="statusLabel(data.request_status)"
              :severity="statusSeverity[data.request_status] || 'secondary'"
            />
          </template>
        </Column>
        <Column header="" style="width: 10rem">
          <template #body="{ data }">
            <div class="eu-toolbar">
              <Button
                v-if="canView('request_get') || canView('data_list')"
                label="Detail"
                size="small"
                text
                @click="openRequestView(data)"
              />
              <Button
                v-if="canEdit('request_update') && rowEditable(data) && standaloneActive"
                label="Ubah"
                size="small"
                text
                @click="openRequestEdit(data)"
              />
            </div>
          </template>
        </Column>
        <template #footer>
          <AppPaginatorBar
            :first="first"
            :rows="limit"
            :total-records="total"
            :rows-per-page-options="rowsPerPageOptions"
            @page="onPage"
          />
        </template>
      </AppTable>
    </EprocDomainCard>
  </div>
</template>
