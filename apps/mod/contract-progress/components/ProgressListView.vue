<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Daftar milestone: filter, ringkasan, dan tabel. Mutasi ada di dialog induk. */
defineProps({
  pageError: { type: String, default: '' },
  breadcrumbGroup: { type: String, default: '' },
  moduleTitle: { type: String, default: '' },
  moduleSubtitle: { type: String, default: '' },
  contractTitle: { type: String, default: '' },
  showSummary: { type: Boolean, default: false },
  summaryToggleLabel: { type: String, default: '' },
  summaryToggleIcon: { type: String, default: '' },
  canWeights: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
  saving: { type: Boolean, default: false },
  activeContractId: { type: String, default: '' },
  summary: { type: Object, default: () => ({}) },
  officialText: { type: String, default: '—' },
  statusOptions: { type: Array, default: () => [] },
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  appliedKeyword: { type: String, default: '' },
  limitOptions: { type: Array, default: () => [] },
  rowRange: { type: String, default: '' },
  page: { type: Number, default: 1 },
  pageCount: { type: Number, default: 1 },
  milestonePages: { type: Array, default: () => [] },
});

/** Filter status daftar. */
const filterStatus = defineModel('filterStatus', { type: String, default: '' });
/** Kata kunci sebelum diterapkan. */
const keyword = defineModel('keyword', { type: String, default: '' });
/** Baris per halaman. */
const limit = defineModel('limit', { type: Number, default: 20 });

const emit = defineEmits([
  'toggle-summary',
  'open-weights',
  'open-create',
  'apply-filters',
  'reload',
  'sort',
  'select',
  'edit',
  'go-page',
  'limit-change',
]);

// ============================================================
// COMPOSABLES
// ============================================================
const { formatDate, formatNumber } = useUtils();

// ============================================================
// HELPERS
// ============================================================
/** Tanggal singkat atau strip. */
function tgl(value) {
  if (!value) return '—';
  try {
    return formatDate(value, 'DM3Y');
  } catch {
    return String(value).slice(0, 10);
  }
}

/** Persen tampilan. */
function pct(value) {
  if (value == null || value === '') return '—';
  return `${formatNumber(Number(value), 2)}%`;
}
</script>

<template>
  <div class="cp-page">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <nav class="cp-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
      <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
      <span>Progres</span>
    </nav>

    <header class="cp-head">
      <div>
        <h1 class="cp-title">{{ moduleTitle }}</h1>
        <p v-if="contractTitle" class="cp-sub">{{ contractTitle }}</p>
      </div>
      <div class="cp-actions">
        <Button
          :icon="summaryToggleIcon"
          :aria-label="summaryToggleLabel"
          severity="secondary"
          outlined
          size="small"
          @click="emit('toggle-summary')"
        />
        <Button
          v-if="canWeights"
          label="Simpan bobot"
          icon="pi pi-percentage"
          severity="secondary"
          outlined
          size="small"
          :disabled="saving || !activeContractId"
          @click="emit('open-weights')"
        />
        <Button
          v-if="canEdit"
          label="Tambah milestone"
          icon="pi pi-plus"
          size="small"
          :disabled="!activeContractId"
          @click="emit('open-create')"
        />
      </div>
    </header>

    <section v-if="showSummary" class="cp-summary" aria-label="Ringkasan progres">
      <article class="cp-stat">
        <span class="cp-stat-icon cp-stat-icon--info"><i class="pi pi-flag" aria-hidden="true"></i></span>
        <div>
          <div class="cp-stat-label">Milestone</div>
          <div class="cp-stat-value">{{ summary.milestone_total ?? 0 }}</div>
        </div>
      </article>
      <article class="cp-stat">
        <span class="cp-stat-icon cp-stat-icon--warn"><i class="pi pi-clock" aria-hidden="true"></i></span>
        <div>
          <div class="cp-stat-label">Menunggu verifikasi</div>
          <div class="cp-stat-value">{{ summary.awaiting_verification ?? 0 }}</div>
        </div>
      </article>
      <article class="cp-stat">
        <span class="cp-stat-icon cp-stat-icon--danger"><i class="pi pi-exclamation-triangle" aria-hidden="true"></i></span>
        <div>
          <div class="cp-stat-label">Perlu revisi</div>
          <div class="cp-stat-value">{{ summary.revision_required ?? 0 }}</div>
        </div>
      </article>
      <article class="cp-stat">
        <span class="cp-stat-icon cp-stat-icon--ok"><i class="pi pi-check" aria-hidden="true"></i></span>
        <div>
          <div class="cp-stat-label">Progres resmi</div>
          <div class="cp-stat-value">{{ officialText }}</div>
        </div>
      </article>
    </section>

    <Message v-if="summary.weights_ok === false" severity="warn" :closable="false">
      Total bobot milestone yang aktif harus 100% sebelum laporan dapat diajukan.
    </Message>

    <section class="cp-card">
      <div class="cp-filters">
        <div class="cp-field">
          <label for="cp-status">Status</label>
          <Select
            id="cp-status"
            v-model="filterStatus"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            show-clear
            placeholder="Semua status"
            size="small"
            @change="emit('apply-filters')"
          />
        </div>
        <div class="cp-field cp-grow">
          <label for="cp-keyword">Cari</label>
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              id="cp-keyword"
              v-model="keyword"
              size="small"
              class="w-full"
              placeholder="Judul milestone atau nomor kontrak"
              @keyup.enter="emit('apply-filters')"
            />
          </IconField>
        </div>
        <Button icon="pi pi-search" label="Cari" size="small" @click="emit('apply-filters')" />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" @click="emit('reload')" />
      </div>
    </section>

    <section class="cp-card">
      <div class="cp-table-scroll">
        <DataTable
          :value="rows"
          lazy
          removable-sort
          :loading="loading"
          data-key="contract_milestone_id"
          size="small"
          @sort="emit('sort', $event)"
        >
          <Column field="contract_milestone_judul" header="Milestone" sortable style="min-width: 16rem">
            <template #body="{ data }">
              <button type="button" class="cp-link" @click="emit('select', data)">
                <AppHighlightText :text="data.contract_milestone_judul" :keyword="appliedKeyword" />
              </button>
              <div v-if="data.contract_milestone_deliverable" class="cp-subline">{{ data.contract_milestone_deliverable }}</div>
              <div class="cp-subline">{{ data.contract_nomor || '—' }}<span v-if="data.contract_title"> · {{ data.contract_title }}</span></div>
            </template>
          </Column>
          <Column field="contract_milestone_bobot" header="Bobot" sortable style="width: 6rem">
            <template #body="{ data }">{{ pct(data.contract_milestone_bobot) }}</template>
          </Column>
          <Column header="Terverifikasi" style="width: 8rem">
            <template #body="{ data }">{{ pct(data.verified_percent) }}</template>
          </Column>
          <Column field="contract_milestone_jatuh_tempo" header="Jatuh tempo" sortable style="width: 8rem">
            <template #body="{ data }">{{ tgl(data.contract_milestone_jatuh_tempo) }}</template>
          </Column>
          <Column field="contract_milestone_status" header="Status" sortable style="width: 11rem">
            <template #body="{ data }">
              <RefStatusTag :status="data.contract_milestone_status" />
            </template>
          </Column>
          <Column header="Aksi" style="width: 7rem">
            <template #body="{ data }">
              <Button
                icon="pi pi-eye"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Laporan progres"
                @click="emit('select', data)"
              />
              <Button
                v-if="canEdit"
                icon="pi pi-pencil"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Ubah milestone"
                @click="emit('edit', data)"
              />
            </template>
          </Column>
          <template #empty>
            <p class="cp-muted">Belum ada milestone pada filter ini.</p>
          </template>
        </DataTable>
      </div>
      <footer class="cp-pager">
        <div class="cp-pager-side">
          <span>Baris per halaman</span>
          <Select v-model="limit" :options="limitOptions" size="small" aria-label="Baris per halaman" @change="emit('limit-change')" />
          <span class="cp-muted">{{ rowRange }}</span>
        </div>
        <div class="cp-pager-side">
          <button type="button" class="cp-page-btn" aria-label="Halaman sebelumnya" :disabled="page <= 1" @click="emit('go-page', page - 1)">
            <i class="pi pi-angle-left" aria-hidden="true"></i>
          </button>
          <button
            v-for="n in milestonePages"
            :key="n"
            type="button"
            class="cp-page-btn"
            :class="{ 'cp-page-btn--on': n === page }"
            @click="emit('go-page', n)"
          >{{ n }}</button>
          <button type="button" class="cp-page-btn" aria-label="Halaman berikutnya" :disabled="page >= pageCount" @click="emit('go-page', page + 1)">
            <i class="pi pi-angle-right" aria-hidden="true"></i>
          </button>
        </div>
      </footer>
    </section>
  </div>
</template>
