<script setup>
/**
 * Modul laporan — pilih jenis rekap, filter periode, AppTable, ekspor CSV.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DatePicker from 'primevue/datepicker';
import Select from 'primevue/select';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './laporan.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'laporan';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatNumber, formatCurrency, formatDate, formatUserFacingError } = useUtils();

/** Loading muat laporan. */
const loading = ref(false);
/** Loading export. */
const exportLoading = ref(false);
/** Error halaman. */
const pageError = ref('');
/** Opsi jenis laporan dari API. */
const reportOptions = ref([]);
/** Jenis laporan terpilih. */
const reportType = ref('request');
/** Rentang tanggal (Date[]). */
const periodDates = ref(null);
/** Kolom hasil. */
const columns = ref([]);
/** Baris hasil. */
const rows = ref([]);
/** Meta periode dari API. */
const periodMeta = ref(null);

/** Payload filter ke API. */
function buildPayload() {
  const payload = { report_type: reportType.value };
  const dates = periodDates.value;
  if (Array.isArray(dates) && dates[0] && dates[1]) {
    /** Format Date → YYYY-MM-DD lokal. */
    const fmt = (d) => {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    };
    payload.period_from = fmt(dates[0]);
    payload.period_to = fmt(dates[1]);
  }
  return payload;
}

/** Muat katalog jenis laporan. */
async function loadCatalog() {
  if (!can('data_list')) {
    pageError.value = 'Anda tidak memiliki izin untuk melihat laporan.';
    return;
  }
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    const data = res.result ?? {};
    reportOptions.value = Array.isArray(data.reports) ? data.reports : [];
    if (reportOptions.value.length && !reportOptions.value.some((r) => r.id === reportType.value)) {
      reportType.value = reportOptions.value[0].id;
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Muat data laporan aktif. */
async function loadReport() {
  const actionMap = {
    request: 'request',
    pengadaan: 'pengadaan',
    vendor: 'vendor',
    metode_jenis: 'metode_jenis',
    kontrak: 'kontrak',
    kinerja: 'kinerja',
    helpdesk: 'helpdesk',
  };
  const action = actionMap[reportType.value];
  if (!action || !can(`lap_${action}`)) {
    pageError.value = 'Anda tidak memiliki izin untuk laporan ini.';
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'lap', action, buildPayload());
    const data = res.result ?? {};
    columns.value = Array.isArray(data.columns) ? data.columns : [];
    rows.value = Array.isArray(data.rows) ? data.rows : [];
    periodMeta.value = data.period ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    columns.value = [];
  } finally {
    loading.value = false;
  }
}

/** Label header kolom. */
function colLabel(key) {
  return String(key || '').replace(/_/g, ' ');
}

/** Format nilai sel. */
function formatCell(key, value) {
  if (value == null || value === '') return '—';
  if (/hps|nilai|total_/i.test(key) && typeof value === 'number') {
    return formatCurrency(value);
  }
  if (/jumlah|hari|rating/i.test(key) && typeof value === 'number') {
    return formatNumber(value);
  }
  return value;
}

/** Unduh CSV via lap_export. */
async function onExport() {
  if (!can('lap_export')) return;
  exportLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'lap', 'export', buildPayload());
    const data = res.result ?? {};
    const exportRows = Array.isArray(data.rows) ? data.rows : [];
    const headers = Array.isArray(data.columns) ? data.columns : [];
    if (!exportRows.length || !headers.length) {
      toast.info('Tidak ada data untuk diekspor.');
      return;
    }
    const lines = [headers.join(';')];
    for (const r of exportRows) {
      lines.push(
        headers
          .map((h) => {
            const v = r[h] == null ? '' : String(r[h]);
            return /[;"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
          })
          .join(';'),
      );
    }
    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-${reportType.value}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success(`Berhasil mengekspor ${exportRows.length} baris.`);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    exportLoading.value = false;
  }
}

/** Subtitle periode. */
const periodCaption = computed(() => {
  const p = periodMeta.value;
  if (!p?.from || !p?.to) return '';
  return `Periode ${formatDate(p.from, 'DM3Y')} – ${formatDate(p.to, 'DM3Y')}`;
});

/** Baris tampilan dengan kunci unik. */
const tableItems = computed(() =>
  rows.value.map((r, i) => ({ ...r, __row_key: String(i) })),
);

watch(reportType, () => {
  void loadReport();
});

onMounted(async () => {
  const now = new Date();
  periodDates.value = [new Date(now.getFullYear(), now.getMonth(), 1), now];
  await loadCatalog();
  await loadReport();
});
</script>

<template>
  <div class="module-laporan">
    <EprocDomainCard title="Laporan & Rekap" icon="ti ti-report-analytics">
      <template #subtitle>
        Rekap operasional pengadaan
        <span v-if="periodCaption"> · {{ periodCaption }}</span>
      </template>
      <template #actions>
        <Button
          label="Muat ulang"
          icon="pi pi-refresh"
          size="small"
          severity="secondary"
          outlined
          :loading="loading"
          @click="loadReport"
        />
        <Button
          v-if="can('lap_export')"
          label="Export CSV"
          icon="pi pi-download"
          size="small"
          :loading="exportLoading"
          @click="onExport"
        />
      </template>

      <AppPageAlert v-if="pageError" class="mb-3">
        {{ pageError }}
      </AppPageAlert>

      <AppTable
        :items="tableItems"
        :loading="loading"
        data-key="__row_key"
        :fill-viewport="false"
      >
        <template #toolbar>
          <AppTableToolbar>
            <div class="lap-toolbar">
              <div class="lap-field">
                <label for="lap-type">Jenis laporan</label>
                <Select
                  id="lap-type"
                  v-model="reportType"
                  :options="reportOptions"
                  option-label="label"
                  option-value="id"
                  placeholder="Pilih laporan"
                  class="w-16rem"
                />
              </div>
              <div class="lap-field">
                <label for="lap-period">Periode</label>
                <DatePicker
                  id="lap-period"
                  v-model="periodDates"
                  selection-mode="range"
                  date-format="dd/mm/yy"
                  show-icon
                  hide-on-range-selection
                  class="w-18rem"
                />
              </div>
              <Button
                label="Terapkan"
                icon="pi pi-check"
                size="small"
                :loading="loading"
                @click="loadReport"
              />
            </div>
          </AppTableToolbar>
        </template>

        <Column
          v-for="col in columns"
          :key="col"
          :field="col"
          :header="colLabel(col)"
        >
          <template #body="{ data }">
            {{ formatCell(col, data[col]) }}
          </template>
        </Column>

        <template #empty>
          <div class="pl-empty">
            <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
            <p>Tidak ada data untuk filter ini.</p>
          </div>
        </template>
        <template #footer>
          <span class="text-sm" style="color: var(--lap-muted)">
            {{ formatNumber(rows.length) }} baris · ekspor CSV (Excel/PDF menyusul)
          </span>
        </template>
      </AppTable>
    </EprocDomainCard>
  </div>
</template>
