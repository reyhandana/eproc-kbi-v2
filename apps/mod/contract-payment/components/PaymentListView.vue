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
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import { TERM_TYPE_LABEL } from './paymentStatus.js';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Daftar termin. Syarat, tagihan, dan bayar dibuka lewat dialog. */
defineProps({
  pageError: { type: String, default: '' },
  contractTitle: { type: String, default: '' },
  summary: { type: Object, default: () => ({}) },
  showSummary: { type: Boolean, default: false },
  summaryToggleLabel: { type: String, default: '' },
  summaryToggleIcon: { type: String, default: '' },
  canEdit: { type: Boolean, default: false },
  activeContractId: { type: String, default: '' },
  statusOptions: { type: Array, default: () => [] },
  rows: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  appliedKeyword: { type: String, default: '' },
  limitOptions: { type: Array, default: () => [] },
  rowRange: { type: String, default: '' },
  page: { type: Number, default: 1 },
  pageCount: { type: Number, default: 1 },
  pageWindow: { type: Array, default: () => [] },
});

/** Filter status daftar. */
const filterStatus = defineModel('filterStatus', { type: String, default: '' });
/** Kata kunci sebelum diterapkan. */
const keyword = defineModel('keyword', { type: String, default: '' });
/** Baris per halaman. */
const limit = defineModel('limit', { type: Number, default: 20 });

const emit = defineEmits(['toggle-summary', 'open-create', 'apply', 'reload', 'sort', 'open-work', 'edit', 'go-page']);

const { formatDate, formatRupiah } = useUtils();

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(value) {
  return value == null || value === '' ? '—' : formatRupiah(Number(value));
}

/** Label jenis termin. */
function typeLabel(value) {
  return TERM_TYPE_LABEL[value] || value || '—';
}

/** Status jadwal yang masih boleh diubah. */
function canEditRow(status) {
  return ['scheduled', 'eligible', 'on_hold'].includes(status);
}
</script>

<template>
  <div class="cpm-page">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <nav class="cpm-crumbs" aria-label="Breadcrumb">
      <span>Contract Management</span>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Termin & Pembayaran</strong>
    </nav>

    <header class="cpm-head">
      <div>
        <h1 class="cpm-title">Termin & Pembayaran</h1>
        <p v-if="contractTitle || summary.current_value != null" class="cpm-sub">
          <template v-if="contractTitle">{{ contractTitle }}</template>
          <template v-if="contractTitle && summary.current_value != null"> · </template>
          <template v-if="summary.current_value != null">Nilai berjalan {{ money(summary.current_value) }}</template>
        </p>
      </div>
      <div class="cpm-actions">
        <Button
          :label="summaryToggleLabel"
          :icon="summaryToggleIcon"
          severity="secondary"
          outlined
          size="small"
          @click="emit('toggle-summary')"
        />
        <Button
          v-if="canEdit"
          label="Tambah termin"
          icon="pi pi-plus"
          size="small"
          :disabled="!activeContractId"
          @click="emit('open-create')"
        />
      </div>
    </header>

    <section v-if="showSummary" class="cpm-summary" aria-label="Ringkasan pembayaran">
      <article class="cpm-stat">
        <span class="cpm-stat-icon cpm-stat-icon--info"><i class="pi pi-wallet" aria-hidden="true"></i></span>
        <div>
          <div class="cpm-stat-label">Tertagih</div>
          <div class="cpm-stat-value">{{ money(summary.nilai_tertagih) }}</div>
        </div>
      </article>
      <article class="cpm-stat">
        <span class="cpm-stat-icon cpm-stat-icon--warn"><i class="pi pi-check" aria-hidden="true"></i></span>
        <div>
          <div class="cpm-stat-label">Disetujui</div>
          <div class="cpm-stat-value">{{ money(summary.nilai_disetujui) }}</div>
        </div>
      </article>
      <article class="cpm-stat">
        <span class="cpm-stat-icon cpm-stat-icon--ok"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
        <div>
          <div class="cpm-stat-label">Dibayar</div>
          <div class="cpm-stat-value">{{ money(summary.nilai_dibayar) }}</div>
        </div>
      </article>
      <article class="cpm-stat">
        <span class="cpm-stat-icon cpm-stat-icon--danger"><i class="pi pi-exclamation-circle" aria-hidden="true"></i></span>
        <div>
          <div class="cpm-stat-label">Sisa kewajiban</div>
          <div class="cpm-stat-value">{{ money(summary.outstanding) }}</div>
        </div>
      </article>
    </section>

    <section class="cpm-card">
      <div class="cpm-filters">
        <div class="cpm-field">
          <label for="cpm-status">Status</label>
          <Select
            v-model="filterStatus"
            input-id="cpm-status"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            placeholder="Semua status"
            show-clear
            size="small"
            @change="emit('apply')"
          />
        </div>
        <div class="cpm-field cpm-grow">
          <label for="cpm-keyword">Cari</label>
          <IconField>
            <InputIcon class="pi pi-search" />
            <InputText
              id="cpm-keyword"
              v-model="keyword"
              placeholder="Nomor atau judul kontrak"
              size="small"
              class="w-full"
              @keyup.enter="emit('apply')"
            />
          </IconField>
        </div>
        <Button icon="pi pi-search" label="Cari" size="small" @click="emit('apply')" />
        <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" @click="emit('reload')" />
      </div>
    </section>

    <section class="cpm-card">
      <h2>Jadwal termin</h2>
      <div class="cpm-table-scroll">
        <DataTable
          :value="rows"
          data-key="contract_payment_term_id"
          lazy
          removable-sort
          :loading="loading"
          size="small"
          @sort="emit('sort', $event)"
        >
          <Column field="urutan" header="Urutan" sortable style="width: 5rem">
            <template #body="{ data }">{{ data.contract_payment_term_urutan }}</template>
          </Column>
          <Column header="Kontrak">
            <template #body="{ data }">
              <button type="button" class="cpm-link" @click="emit('open-work', data)">
                <AppHighlightText :text="data.contract_nomor || '—'" :keyword="appliedKeyword" />
              </button>
              <div class="cpm-muted">{{ typeLabel(data.contract_payment_term_tipe) }}</div>
            </template>
          </Column>
          <Column field="nilai" header="Nilai" sortable>
            <template #body="{ data }">
              <div>{{ money(data.contract_payment_term_nilai) }}</div>
              <div v-if="data.contract_payment_term_persen != null" class="cpm-muted">{{ data.contract_payment_term_persen }}%</div>
            </template>
          </Column>
          <Column field="jatuh_tempo" header="Jatuh tempo" sortable>
            <template #body="{ data }">{{ data.contract_payment_term_jatuh_tempo ? formatDate(data.contract_payment_term_jatuh_tempo, 'DM3Y') : '—' }}</template>
          </Column>
          <Column field="status" header="Status" sortable>
            <template #body="{ data }"><RefStatusTag :status="data.contract_payment_term_status" kind="term" /></template>
          </Column>
          <Column header="Aksi" style="width: 6.5rem">
            <template #body="{ data }">
              <Button
                icon="pi pi-eye"
                text
                rounded
                size="small"
                aria-label="Syarat dan tagihan"
                @click="emit('open-work', data)"
              />
              <Button
                v-if="canEdit && canEditRow(data.contract_payment_term_status)"
                icon="pi pi-pencil"
                text
                rounded
                size="small"
                aria-label="Ubah termin"
                @click="emit('edit', data)"
              />
            </template>
          </Column>
          <template #empty>Belum ada jadwal termin.</template>
        </DataTable>
      </div>
      <footer class="cpm-foot">
        <span class="cpm-muted">{{ rowRange }}</span>
        <div class="cpm-pages">
          <Select v-model="limit" :options="limitOptions" size="small" aria-label="Baris per halaman" @change="emit('apply')" />
          <Button icon="pi pi-angle-left" text rounded size="small" aria-label="Halaman sebelumnya" :disabled="page <= 1" @click="emit('go-page', page - 1)" />
          <Button
            v-for="n in pageWindow"
            :key="n"
            :label="String(n)"
            size="small"
            :outlined="n !== page"
            @click="emit('go-page', n)"
          />
          <Button icon="pi pi-angle-right" text rounded size="small" aria-label="Halaman berikutnya" :disabled="page >= pageCount" @click="emit('go-page', page + 1)" />
        </div>
      </footer>
    </section>
  </div>
</template>
