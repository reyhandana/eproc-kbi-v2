<script setup>
/**
 * Layar dashboard sebaran: header, KPI, peta, chart bawah — mengikuti mockup.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Chart from 'primevue/chart';
import DatePicker from 'primevue/datepicker';
import Popover from 'primevue/popover';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import {
  CLUSTER_SIZE_LEGEND,
  ORDER_STATUS_COLORS,
  formatCompactRp,
  formatPeriodLabelId,
} from '../helpers.ts';
import SebaranMapView from './SebaranMapView.vue';

const props = defineProps({
  /** Payload summary API. */
  summary: { type: Object, default: null },
  /** Opsi filter wilayah. */
  filterOptions: { type: Object, default: () => ({ provinces: [], cities: [] }) },
  /** Loading. */
  loading: { type: Boolean, default: false },
  /** Formatter. */
  formatNumber: { type: Function, required: true },
  formatDate: { type: Function, required: true },
  /** Filter aktif. */
  province: { type: String, default: null },
  city: { type: String, default: null },
  periodFrom: { type: String, required: true },
  periodTo: { type: String, required: true },
  mapMode: { type: String, default: 'sebaran' },
});

const emit = defineEmits([
  'update:province',
  'update:city',
  'update:mapMode',
  'period-change',
  'reset-filters',
  'refresh',
]);

/** Ref peta. */
const mapRef = ref(null);
/** Popover periode. */
const periodPop = ref(null);
/** Tanggal di DatePicker. */
const periodDates = ref(null);
/** Tahun tren (dari summary). */
const trendYear = computed(() => props.summary?.period?.year ?? new Date().getFullYear());

/** Opsi mode peta. */
const mapModeOptions = [
  { label: 'Sebaran Customer', value: 'sebaran' },
  { label: 'Heatmap Order', value: 'heatmap' },
];

/** Opsi negara (tetap Indonesia). */
const countryOptions = [{ label: 'Indonesia', value: 'Indonesia' }];
/** Nilai negara (locked). */
const countryValue = ref('Indonesia');

/** Kota terfilter menurut provinsi. */
const cityOptions = computed(() => {
  const all = props.filterOptions?.cities || [];
  if (!props.province) return all;
  return all.filter((c) => c.province === props.province);
});

/** Sinkron DatePicker dari periode props. */
watch(
  () => [props.periodFrom, props.periodTo],
  ([from, to]) => {
    if (!from || !to) return;
    periodDates.value = [new Date(`${from}T00:00:00`), new Date(`${to}T00:00:00`)];
  },
  { immediate: true },
);

/** Label tombol periode. */
const periodLabel = computed(() => formatPeriodLabelId(props.periodFrom, props.periodTo));

/** Kartu KPI (6 kolom seperti mockup). */
const kpiCards = computed(() => {
  const k = props.summary?.kpi;
  if (!k) return [];
  const lastLabel = formatLastOrder(k.last_order_date, k.last_order_at);
  return [
    {
      key: 'customers',
      label: 'Total Customers',
      value: props.formatNumber(k.total_customers ?? 0),
      change: k.total_customers_change_pct,
      changeLabel: `${props.formatNumber(k.total_customers_change_pct ?? 0)}%`,
      icon: 'pi pi-users',
      tone: 'blue',
    },
    {
      key: 'orders',
      label: 'Total Orders',
      value: props.formatNumber(k.total_orders ?? 0),
      change: k.total_orders_change_pct,
      changeLabel: formatChange(k.total_orders_change_pct),
      icon: 'pi pi-shopping-bag',
      tone: 'green',
    },
    {
      key: 'revenue',
      label: 'Total Revenue',
      value: formatCompactRp(k.total_revenue ?? 0),
      change: k.total_revenue_change_pct,
      changeLabel: formatChange(k.total_revenue_change_pct),
      icon: 'pi pi-wallet',
      tone: 'purple',
    },
    {
      key: 'aov',
      label: 'Avg Order Value',
      value: formatCompactRp(k.avg_order_value ?? 0),
      change: k.avg_order_value_change_pct,
      changeLabel: formatChange(k.avg_order_value_change_pct),
      icon: 'pi pi-chart-line',
      tone: 'orange',
    },
    {
      key: 'cities',
      label: 'Cities Covered',
      value: props.formatNumber(k.cities_covered ?? 0),
      caption: `${props.formatNumber(k.provinces_covered ?? 0)} dari ${props.formatNumber(k.provinces_total ?? 34)} provinsi`,
      icon: 'pi pi-map-marker',
      tone: 'teal',
    },
    {
      key: 'last',
      label: 'Last Order',
      value: lastLabel.primary,
      caption: lastLabel.secondary,
      icon: 'pi pi-calendar',
      tone: 'pink',
    },
  ];
});

/** Format % perubahan dengan panah. */
function formatChange(pct) {
  const n = Number(pct ?? 0);
  const arrow = n >= 0 ? '↑' : '↓';
  return `${arrow} ${Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
}

/** Label last order. */
function formatLastOrder(dateYmd, atIso) {
  if (!dateYmd) return { primary: '—', secondary: 'Belum ada order' };
  const today = new Date();
  const ymdToday = today.toISOString().slice(0, 10);
  const primary = dateYmd === ymdToday ? 'Hari ini' : props.formatDate(dateYmd);
  let secondary = props.formatDate(dateYmd);
  if (atIso) {
    const d = new Date(atIso);
    if (!Number.isNaN(d.getTime())) {
      const hh = String(d.getHours()).padStart(2, '0');
      const mm = String(d.getMinutes()).padStart(2, '0');
      secondary = `${props.formatDate(dateYmd)}, ${hh}:${mm}`;
    }
  }
  return { primary, secondary };
}

/** Data chart top customer. */
const topCustChart = computed(() => {
  const rows = props.summary?.top_cities_customers || [];
  return {
    labels: rows.map((r) => r.city),
    datasets: [
      {
        label: 'Customer',
        data: rows.map((r) => r.value),
        backgroundColor: '#3b82f6',
        borderRadius: 4,
        barThickness: 14,
      },
    ],
  };
});

/** Data chart top revenue. */
const topRevChart = computed(() => {
  const rows = props.summary?.top_cities_revenue || [];
  return {
    labels: rows.map((r) => r.city),
    datasets: [
      {
        label: 'Revenue',
        data: rows.map((r) => r.value),
        backgroundColor: '#22c55e',
        borderRadius: 4,
        barThickness: 14,
      },
    ],
  };
});

/** Opsi chart horizontal bar. */
const barOpts = computed(() => ({
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label(ctx) {
          const v = ctx.raw;
          if (ctx.dataset.label === 'Revenue') return formatCompactRp(v);
          return props.formatNumber(v);
        },
      },
    },
  },
  scales: {
    x: {
      grid: { color: 'rgba(148,163,184,0.2)' },
      ticks: {
        font: { size: 10 },
        callback(v) {
          if (this.chart?.data?.datasets?.[0]?.label === 'Revenue') {
            return formatCompactRp(v);
          }
          return v;
        },
      },
    },
    y: {
      grid: { display: false },
      ticks: { font: { size: 11 } },
    },
  },
}));

/** Opsi chart revenue (pakai formatCompact di tooltip saja; sumbu X sederhana). */
const revBarOpts = computed(() => ({
  indexAxis: 'y',
  responsive: true,
  maintainAspectRatio: false,
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label(ctx) {
          return formatCompactRp(ctx.raw);
        },
      },
    },
  },
  scales: {
    x: {
      grid: { color: 'rgba(148,163,184,0.2)' },
      ticks: {
        font: { size: 9 },
        callback(v) {
          return formatCompactRp(v);
        },
      },
    },
    y: {
      grid: { display: false },
      ticks: { font: { size: 11 } },
    },
  },
}));

/** Urutan status di legenda statistik order. */
const STATUS_ORDER = ['DELIVERED', 'SHIPPED', 'PROCESSING', 'PENDING', 'CANCELLED', 'RETURNED'];

/** Donut status order (urut tetap). */
const statusRowsSorted = computed(() => {
  const rows = [...(props.summary?.order_by_status || [])];
  rows.sort((a, b) => {
    const ia = STATUS_ORDER.indexOf(a.status);
    const ib = STATUS_ORDER.indexOf(b.status);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  return rows;
});

/** Data chart donut. */
const statusChart = computed(() => {
  const rows = statusRowsSorted.value;
  return {
    labels: rows.map((r) => r.label),
    datasets: [
      {
        data: rows.map((r) => r.count),
        backgroundColor: rows.map((r) => ORDER_STATUS_COLORS[r.status] || '#94a3b8'),
        borderWidth: 2,
        borderColor: '#ffffff',
        hoverOffset: 3,
      },
    ],
  };
});

/** Opsi chart donut (tooltip baca baris terurut). */
const statusOpts = computed(() => ({
  responsive: true,
  maintainAspectRatio: false,
  cutout: '72%',
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label(ctx) {
          const row = statusRowsSorted.value[ctx.dataIndex];
          if (!row) return '';
          return ` ${row.label}: ${row.count} (${row.pct}%)`;
        },
      },
    },
  },
}));

/** Total order untuk pusat donut. */
const statusTotal = computed(() => props.summary?.kpi?.total_orders ?? 0);

/** Legend status (urut). */
const statusLegend = computed(() => statusRowsSorted.value);

/** Tren bulanan. */
const trendChart = computed(() => {
  const rows = props.summary?.monthly_trend || [];
  return {
    labels: rows.map((r) => r.label),
    datasets: [
      {
        label: 'Orders',
        data: rows.map((r) => r.orders),
        borderColor: '#2563eb',
        backgroundColor: 'rgba(37,99,235,0.12)',
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        pointBackgroundColor: '#2563eb',
        pointBorderColor: '#fff',
        pointBorderWidth: 2,
      },
    ],
  };
});

const trendOpts = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
  scales: {
    x: { grid: { display: false }, ticks: { font: { size: 10 } } },
    y: {
      beginAtZero: true,
      grid: { color: 'rgba(148,163,184,0.25)' },
      ticks: { font: { size: 10 } },
    },
  },
};

/** Terapkan periode dari DatePicker. */
function applyPeriod() {
  const dates = periodDates.value;
  if (!Array.isArray(dates) || dates.length < 2 || !dates[0] || !dates[1]) return;
  const toYmd = (d) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  };
  emit('period-change', { from: toYmd(dates[0]), to: toYmd(dates[1]) });
  periodPop.value?.hide?.();
}

/** Reset filter wilayah. */
function onResetFilters() {
  emit('reset-filters');
}

/** Label waktu update. */
const updatedLabel = computed(() => {
  const raw = props.summary?.updated_at;
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
});

defineExpose({
  invalidateMap: () => mapRef.value?.invalidate?.(),
});
</script>

<template>
  <div class="dsc-scroll">
    <!-- Header -->
    <div class="dsc-page-header">
      <div>
        <h1 class="dsc-page-title">
          Peta Sebaran Customer &amp; Heatmap Order
        </h1>
        <p class="dsc-page-subtitle">
          Visualisasi sebaran customer dan kepadatan order di seluruh Indonesia.
        </p>
      </div>
      <div class="dsc-header-actions">
        <button
          type="button"
          class="dsc-period-btn"
          aria-label="Pilih periode"
          @click="periodPop?.toggle?.($event)"
        >
          <i
            class="pi pi-calendar"
            aria-hidden="true"
          />
          <span>{{ periodLabel }}</span>
          <i
            class="pi pi-chevron-down"
            aria-hidden="true"
          />
        </button>
        <Popover ref="periodPop">
          <div class="dsc-period-pop">
            <DatePicker
              v-model="periodDates"
              selection-mode="range"
              :manual-input="false"
              date-format="dd M yy"
              show-icon
            />
            <Button
              class="mt-2 w-full"
              label="Terapkan"
              size="small"
              @click="applyPeriod"
            />
          </div>
        </Popover>
        <Button
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          rounded
          aria-label="Muat ulang"
          :loading="loading"
          @click="emit('refresh')"
        />
      </div>
    </div>

    <!-- KPI -->
    <div class="dsc-kpi-grid">
      <div
        v-for="card in kpiCards"
        :key="card.key"
        class="dsc-kpi-card"
      >
        <div class="dsc-kpi-top">
          <div class="dsc-kpi-text">
            <p class="dsc-kpi-label">
              {{ card.label }}
            </p>
            <p class="dsc-kpi-value">
              {{ card.value }}
            </p>
            <p
              v-if="card.change != null && card.key !== 'cities' && card.key !== 'last'"
              class="dsc-kpi-trend"
              :class="Number(card.change) >= 0 ? 'is-up' : 'is-down'"
            >
              {{ card.changeLabel }}
            </p>
            <p
              v-else-if="card.caption"
              class="dsc-kpi-caption"
            >
              {{ card.caption }}
            </p>
          </div>
          <span
            class="dsc-kpi-icon"
            :class="`dsc-kpi-icon--${card.tone}`"
          >
            <i
              :class="card.icon"
              aria-hidden="true"
            />
          </span>
        </div>
      </div>
      <template v-if="!kpiCards.length && loading">
        <div
          v-for="i in 6"
          :key="`sk-${i}`"
          class="dsc-kpi-card dsc-kpi-skeleton"
        />
      </template>
    </div>

    <!-- Map card -->
    <div class="dsc-map-card">
      <div class="dsc-map-toolbar">
        <Select
          v-model="countryValue"
          :options="countryOptions"
          option-label="label"
          option-value="value"
          class="dsc-country-select"
          disabled
        />
        <SelectButton
          :model-value="mapMode"
          :options="mapModeOptions"
          option-label="label"
          option-value="value"
          :allow-empty="false"
          class="dsc-mode-toggle"
          aria-label="Mode peta"
          @update:model-value="emit('update:mapMode', $event)"
        />
      </div>

      <div class="dsc-map-body">
        <SebaranMapView
          ref="mapRef"
          :clusters="summary?.clusters || []"
          :points="summary?.points || []"
          :map-mode="mapMode"
          :format-number="formatNumber"
        />

        <div
          v-if="loading"
          class="dsc-map-loading"
        >
          <ProgressSpinner
            style="width: 2.4rem; height: 2.4rem"
            stroke-width="4"
          />
          <span>Memuat peta…</span>
        </div>

        <!-- Panel kanan: legenda + filter -->
        <aside class="dsc-map-side">
          <div class="dsc-side-block">
            <h3 class="dsc-side-title">
              Legenda — Sebaran
            </h3>
            <p class="dsc-legend-hint">
              Klik grup untuk zoom &amp; pecah ke lokasi lebih detail.
            </p>
            <ul class="dsc-legend-list">
              <li
                v-for="item in CLUSTER_SIZE_LEGEND"
                :key="item.label"
                class="dsc-legend-item"
              >
                <span
                  class="dsc-legend-dot"
                  :style="{ width: `${item.px * 0.55}px`, height: `${item.px * 0.55}px` }"
                />
                <span>{{ item.label }} lokasi</span>
              </li>
            </ul>
          </div>

          <div class="dsc-side-block">
            <h3 class="dsc-side-title">
              Filter Wilayah
            </h3>
            <div class="dsc-side-filters">
              <Select
                :model-value="province"
                :options="filterOptions.provinces || []"
                option-label="label"
                option-value="value"
                placeholder="Semua Provinsi"
                show-clear
                filter
                fluid
                @update:model-value="emit('update:province', $event)"
              />
              <Select
                :model-value="city"
                :options="cityOptions"
                option-label="label"
                option-value="value"
                placeholder="Semua Kota"
                show-clear
                filter
                fluid
                @update:model-value="emit('update:city', $event)"
              />
              <Button
                label="Reset Filter"
                icon="pi pi-refresh"
                severity="secondary"
                text
                size="small"
                class="dsc-reset-btn"
                @click="onResetFilters"
              />
            </div>
          </div>
        </aside>
      </div>
    </div>

    <!-- Bottom widgets -->
    <div class="dsc-widget-grid">
      <div class="dsc-card">
        <div class="dsc-card-head">
          <h3 class="dsc-card-title">
            Top 5 Kota — Customer Terbanyak
          </h3>
        </div>
        <div class="dsc-card-body dsc-chart-box">
          <Chart
            v-if="topCustChart.labels.length"
            type="bar"
            :data="topCustChart"
            :options="barOpts"
          />
          <p
            v-else
            class="dsc-empty"
          >
            Belum ada data
          </p>
        </div>
      </div>

      <div class="dsc-card">
        <div class="dsc-card-head">
          <h3 class="dsc-card-title">
            Top 5 Kota — Revenue Tertinggi
          </h3>
        </div>
        <div class="dsc-card-body dsc-chart-box">
          <Chart
            v-if="topRevChart.labels.length"
            type="bar"
            :data="topRevChart"
            :options="revBarOpts"
          />
          <p
            v-else
            class="dsc-empty"
          >
            Belum ada data
          </p>
        </div>
      </div>

      <div class="dsc-card dsc-card--status">
        <div class="dsc-card-head">
          <h3 class="dsc-card-title">
            Statistik Order
          </h3>
        </div>
        <div class="dsc-card-body dsc-status-body">
          <template v-if="statusLegend.length">
            <div class="dsc-donut-wrap">
              <Chart
                type="doughnut"
                :data="statusChart"
                :options="statusOpts"
              />
              <div class="dsc-donut-center">
                <strong>{{ formatNumber(statusTotal) }}</strong>
                <span>Total Orders</span>
              </div>
            </div>
            <ul class="dsc-status-legend">
              <li
                v-for="row in statusLegend"
                :key="row.status"
              >
                <span
                  class="dsc-status-swatch"
                  :style="{ background: ORDER_STATUS_COLORS[row.status] || '#94a3b8' }"
                  aria-hidden="true"
                />
                <span class="dsc-status-name">{{ row.label }}</span>
                <span class="dsc-status-count">{{ formatNumber(row.count) }}</span>
                <span class="dsc-status-pct">{{ row.pct }}%</span>
              </li>
            </ul>
          </template>
          <p
            v-else
            class="dsc-empty"
          >
            Belum ada data order pada periode ini
          </p>
        </div>
      </div>

      <div class="dsc-card">
        <div class="dsc-card-head">
          <h3 class="dsc-card-title">
            Trend Order (Bulanan)
          </h3>
          <Tag
            :value="String(trendYear)"
            severity="secondary"
          />
        </div>
        <div class="dsc-card-body dsc-chart-box">
          <Chart
            type="line"
            :data="trendChart"
            :options="trendOpts"
          />
        </div>
      </div>
    </div>

    <!-- Footer -->
    <div class="dsc-page-footer">
      <span>Sumber data: data pelanggan &amp; pesanan contoh (Indonesia)</span>
      <span class="inline-flex align-items-center gap-2">
        <i
          class="pi pi-sync"
          aria-hidden="true"
        />
        Terakhir diperbarui: {{ updatedLabel }}
      </span>
    </div>
  </div>
</template>
