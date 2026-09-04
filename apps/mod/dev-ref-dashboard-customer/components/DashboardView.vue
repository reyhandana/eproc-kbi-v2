<script setup>
/**
 * Layar utama dashboard customer/order — layout & widget mengikuti mockup.
 */
import { computed, ref, watch } from 'vue';
import Chart from 'primevue/chart';
import DatePicker from 'primevue/datepicker';
import Popover from 'primevue/popover';
import ProgressBar from 'primevue/progressbar';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Tag from 'primevue/tag';
import { formatCompactRp, paymentMethodLabel } from '../helpers.ts';
import DashSparkline from './DashSparkline.vue';
import DashStarRating from './DashStarRating.vue';
import DashStatusTag from './DashStatusTag.vue';

const props = defineProps({
  /** Payload stats.summary dari API. */
  summary: { type: Object, default: null },
  /** Flag loading. */
  loading: { type: Boolean, default: false },
  /** Formatter angka (useUtils). */
  formatNumber: { type: Function, required: true },
  /** Formatter mata uang penuh (useUtils). */
  formatCurrency: { type: Function, required: true },
  /** Formatter tanggal tampilan. */
  formatDate: { type: Function, required: true },
  /** Opsi sumber data (live/demo). */
  sourceOptions: { type: Array, default: () => [] },
  /** Apakah demo bisa dipilih. */
  dummySelectable: { type: Boolean, default: false },
  /** Sedang mode demo. */
  isDummyActive: { type: Boolean, default: false },
  /** v-model sumber data. */
  dataSource: { type: String, default: 'live' },
});

const emit = defineEmits(['update:dataSource', 'period-change']);

/** Ref popover filter periode. */
const periodPop = ref(null);
/** Rentang tanggal di DatePicker (Date[]). */
const periodDates = ref(null);
/** Metrik chart tren (placeholder UI mockup). */
const trendMetric = ref('revenue');
/** Opsi dropdown metrik tren. */
const trendMetricOptions = [
  { label: 'Revenue (Rp)', value: 'revenue' },
  { label: 'Orders', value: 'orders' },
];

/** Opsi switcher Live / Demo dengan ikon. */
const sourceSwitcherOptions = computed(() =>
  (props.sourceOptions || []).map((o) => ({
    ...o,
    icon: o.value === 'dummy' ? 'pi pi-sparkles' : 'pi pi-database',
  })),
);

/** Sinkron DatePicker dari period API. */
watch(
  () => props.summary?.period,
  (p) => {
    if (!p?.from || !p?.to) return;
    periodDates.value = [new Date(`${p.from}T00:00:00`), new Date(`${p.to}T00:00:00`)];
  },
  { immediate: true },
);

/** Kartu KPI. */
const kpiCards = computed(() => {
  const k = props.summary?.kpi;
  const compare = props.summary?.period?.compare_label || 'vs periode lalu';
  if (!k) return [];
  return [
    {
      key: 'customers',
      label: 'Total Customers',
      value: props.formatNumber(k.total_customers ?? 0),
      caption: k.total_customers_caption,
      change: k.total_customers_change_pct,
      icon: 'pi pi-users',
      tone: 'blue',
      compare,
    },
    {
      key: 'active',
      label: 'Active Customers',
      value: props.formatNumber(k.active_customers ?? 0),
      caption: k.active_customers_caption,
      change: k.active_customers_change_pct,
      icon: 'pi pi-user',
      tone: 'green',
      compare,
    },
    {
      key: 'orders',
      label: 'Total Orders',
      value: props.formatNumber(k.total_orders ?? 0),
      caption: k.total_orders_caption,
      change: k.total_orders_change_pct,
      icon: 'pi pi-shopping-cart',
      tone: 'orange',
      compare,
    },
    {
      key: 'revenue',
      label: 'Total Revenue',
      value: formatCompactRp(k.total_revenue ?? 0),
      caption: k.total_revenue_caption,
      change: k.total_revenue_change_pct,
      icon: 'pi pi-wallet',
      tone: 'purple',
      compare,
    },
    {
      key: 'aov',
      label: 'Average Order Value',
      value: formatCompactRp(k.avg_order_value ?? 0),
      caption: k.avg_order_value_caption,
      change: k.avg_order_value_change_pct,
      icon: 'pi pi-chart-line',
      tone: 'teal',
      compare,
    },
  ];
});

/** Item ringkasan performa. */
const perfItems = computed(() => {
  const p = props.summary?.performance;
  if (!p) return [];
  return [
    {
      key: 'revenue',
      label: 'Revenue',
      value: formatCompactRp(p.revenue ?? 0),
      change: p.revenue_change_pct,
      spark: p.sparklines?.revenue || [],
      color: '#7c3aed',
    },
    {
      key: 'orders',
      label: 'Orders',
      value: props.formatNumber(p.orders ?? 0),
      change: p.orders_change_pct,
      spark: p.sparklines?.orders || [],
      color: '#2563eb',
    },
    {
      key: 'new_customers',
      label: 'New Customers',
      value: props.formatNumber(p.new_customers ?? 0),
      change: p.new_customers_change_pct,
      spark: p.sparklines?.new_customers || [],
      color: '#16a34a',
    },
  ];
});

/** Data Chart.js area revenue. */
const revenueChartData = computed(() => {
  const t = props.summary?.revenue_trend;
  const labels = t?.labels ?? [];
  const values = t?.values ?? [];
  return {
    labels,
    datasets: [
      {
        label: 'Revenue (Rp)',
        data: values,
        fill: true,
        borderColor: '#2563eb',
        backgroundColor: (ctx) => {
          const chart = ctx.chart;
          const { ctx: c, chartArea } = chart;
          if (!chartArea) return 'rgba(37, 99, 235, 0.12)';
          const g = c.createLinearGradient(0, chartArea.top, 0, chartArea.bottom);
          g.addColorStop(0, 'rgba(37, 99, 235, 0.28)');
          g.addColorStop(1, 'rgba(37, 99, 235, 0.02)');
          return g;
        },
        tension: 0.4,
        pointRadius: 2.5,
        pointHoverRadius: 4,
        pointBackgroundColor: '#2563eb',
        borderWidth: 2.25,
      },
    ],
  };
});

/** Opsi chart revenue. */
const revenueChartOptions = {
  maintainAspectRatio: false,
  layout: { padding: { top: 2, right: 4, bottom: 0, left: 0 } },
  interaction: { mode: 'index', intersect: false },
  plugins: {
    legend: { display: false },
    tooltip: {
      callbacks: {
        label(ctx) {
          const v = Number(ctx.raw ?? 0);
          return ` ${formatCompactRp(v)}`;
        },
      },
    },
  },
  scales: {
    x: {
      grid: { display: false },
      ticks: { color: '#94a3b8', font: { size: 9 }, maxRotation: 0 },
      border: { display: false },
    },
    y: {
      grid: { color: 'rgba(148, 163, 184, 0.18)', drawBorder: false },
      ticks: {
        color: '#94a3b8',
        font: { size: 9 },
        maxTicksLimit: 5,
        callback(v) {
          const n = Number(v);
          if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}M`;
          if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(0)}jt`;
          return String(n);
        },
      },
      border: { display: false },
    },
  },
};

/** Data donut status order. */
const statusChartData = computed(() => {
  const rows = props.summary?.order_status ?? [];
  return {
    labels: rows.map((r) => r.label),
    datasets: [
      {
        data: rows.map((r) => r.count),
        backgroundColor: rows.map((r) => r.color),
        borderWidth: 0,
        hoverOffset: 4,
      },
    ],
  };
});

/** Opsi donut status. */
const statusChartOptions = {
  cutout: '74%',
  maintainAspectRatio: false,
  plugins: { legend: { display: false }, tooltip: { enabled: true } },
};

/** Data donut verified. */
const verifiedChartData = computed(() => {
  const v = props.summary?.verified;
  return {
    labels: ['Verified', 'Unverified'],
    datasets: [
      {
        data: [v?.verified ?? 0, v?.unverified ?? 0],
        backgroundColor: ['#16a34a', '#cbd5e1'],
        borderWidth: 0,
      },
    ],
  };
});

/** Opsi donut verified. */
const verifiedChartOptions = {
  cutout: '72%',
  maintainAspectRatio: false,
  plugins: { legend: { display: false } },
};

/** Data bar chart pesanan per hari. */
const weekdayChartData = computed(() => {
  const w = props.summary?.orders_by_weekday;
  return {
    labels: w?.labels ?? [],
    datasets: [
      {
        label: 'Orders',
        data: w?.values ?? [],
        backgroundColor: '#3b82f6',
        hoverBackgroundColor: '#2563eb',
        borderRadius: 6,
        borderSkipped: false,
        maxBarThickness: 28,
      },
    ],
  };
});

/** Opsi bar chart weekday. */
const weekdayChartOptions = {
  maintainAspectRatio: false,
  layout: { padding: { top: 4, right: 4, bottom: 0, left: 0 } },
  plugins: { legend: { display: false } },
  scales: {
    x: {
      grid: { display: false },
      ticks: { color: '#94a3b8', font: { size: 10 } },
      border: { display: false },
    },
    y: {
      beginAtZero: true,
      grid: { color: 'rgba(148, 163, 184, 0.18)', drawBorder: false },
      ticks: { color: '#94a3b8', font: { size: 9 }, maxTicksLimit: 5 },
      border: { display: false },
    },
  },
};

/** Max orders kota untuk lebar bar. */
const maxCityOrders = computed(() => {
  const rows = props.summary?.top_cities ?? [];
  return Math.max(...rows.map((r) => Number(r.orders) || 0), 1);
});

/** Format tren +X,X%. */
function formatChange(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return '—';
  const sign = n > 0 ? '+' : n < 0 ? '−' : '';
  return `${sign}${Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;
}

/** Buka popover periode. */
function togglePeriod(event) {
  periodPop.value?.toggle?.(event);
}

/** Terapkan rentang dari DatePicker. */
function applyPeriod() {
  const dates = periodDates.value;
  if (!Array.isArray(dates) || !dates[0] || !dates[1]) return;
  /** Format Date ke YYYY-MM-DD. */
  const ymd = (d) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  emit('period-change', { from: ymd(dates[0]), to: ymd(dates[1]) });
  periodPop.value?.hide?.();
}

/** Update sumber data. */
function onSourceChange(v) {
  emit('update:dataSource', v);
}

/** Lebar bar kota (%). */
function cityBarWidth(orders) {
  return Math.max(6, Math.round((Number(orders) / maxCityOrders.value) * 100));
}

/** Format nilai current/target pada kartu goal. */
function formatGoalValue(value, unit) {
  if (unit === 'currency') return formatCompactRp(value);
  return props.formatNumber(value ?? 0);
}

/** Lebar track distribusi rating. */
function ratingBarWidth(pct) {
  return Math.max(4, Math.min(100, Number(pct) || 0));
}
</script>

<template>
  <div class="ddc-scroll">
    <div
      v-if="loading && !summary"
      class="ddc-loading"
    >
      <ProgressSpinner
        style="width: 2.5rem; height: 2.5rem"
        stroke-width="4"
      />
    </div>

    <template v-else-if="summary">
      <!-- Header -->
      <div class="ddc-page-header">
        <div>
          <h1 class="ddc-page-title">Dashboard</h1>
          <p class="ddc-page-subtitle">
            Monitor customers, orders, revenue, and activity in real-time.
          </p>
        </div>
        <div class="ddc-header-actions">
          <div
            v-if="dummySelectable"
            class="ddc-source-switch"
          >
            <span class="ddc-source-switch-label">Sumber data</span>
            <SelectButton
              :model-value="dataSource"
              :options="sourceSwitcherOptions"
              option-label="label"
              option-value="value"
              :allow-empty="false"
              aria-label="Pilih sumber data live atau demo"
              @update:model-value="onSourceChange"
            >
              <template #option="{ option }">
                <span class="ddc-source-opt">
                  <i
                    :class="option.icon"
                    aria-hidden="true"
                  />
                  {{ option.label }}
                </span>
              </template>
            </SelectButton>
          </div>
          <Tag
            v-if="isDummyActive || summary.is_dummy"
            severity="info"
            value="Mode demo"
            rounded
            icon="pi pi-sparkles"
          />
          <button
            type="button"
            class="ddc-period-btn"
            aria-label="Filter periode"
            @click="togglePeriod"
          >
            <i
              class="pi pi-calendar"
              aria-hidden="true"
            />
            <span>{{ summary.period?.label || 'Periode' }}</span>
            <i
              class="pi pi-chevron-down"
              aria-hidden="true"
            />
          </button>
          <Popover ref="periodPop">
            <div class="flex flex-column gap-2 p-1">
              <DatePicker
                v-model="periodDates"
                selection-mode="range"
                :manual-input="false"
                date-format="dd M yy"
                show-icon
                fluid
              />
              <button
                type="button"
                class="ddc-period-btn justify-content-center"
                @click="applyPeriod"
              >
                Terapkan
              </button>
            </div>
          </Popover>
        </div>
      </div>

      <!-- KPI -->
      <div class="ddc-kpi-grid">
        <div
          v-for="card in kpiCards"
          :key="card.key"
          class="ddc-kpi-card"
        >
          <div class="ddc-kpi-top">
            <span
              class="ddc-kpi-icon"
              :class="`ddc-kpi-icon--${card.tone}`"
              aria-hidden="true"
            >
              <i :class="card.icon" />
            </span>
            <div class="ddc-kpi-text">
              <p class="ddc-kpi-label">{{ card.label }}</p>
              <p class="ddc-kpi-value">{{ card.value }}</p>
              <p
                v-if="card.caption"
                class="ddc-kpi-caption"
              >{{ card.caption }}</p>
            </div>
          </div>
          <p
            class="ddc-kpi-trend"
            :class="{ 'ddc-kpi-trend--down': Number(card.change) < 0 }"
          >
            <i
              class="pi"
              :class="Number(card.change) < 0 ? 'pi-arrow-down' : 'pi-arrow-up'"
              aria-hidden="true"
            />
            <span>{{ formatChange(card.change) }}</span>
            <span class="ddc-kpi-trend-muted">{{ card.compare }}</span>
          </p>
        </div>
      </div>

      <!-- Charts row -->
      <div class="ddc-row-charts">
        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Tren Revenue (Rp) — 12 Bulan Terakhir</h2>
            <Select
              v-model="trendMetric"
              :options="trendMetricOptions"
              option-label="label"
              option-value="value"
              class="ddc-metric-select"
              aria-label="Metrik tren"
            />
          </div>
          <div class="ddc-chart-wrap">
            <Chart
              type="line"
              :data="revenueChartData"
              :options="revenueChartOptions"
              class="h-full w-full"
            />
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Distribusi Status Pesanan</h2>
          </div>
          <div class="ddc-card-body">
            <div class="ddc-chart-wrap ddc-chart-wrap--donut">
              <Chart
                type="doughnut"
                :data="statusChartData"
                :options="statusChartOptions"
                class="h-full w-full"
              />
              <div class="ddc-donut-center">
                <div class="ddc-donut-center-value">
                  {{ formatNumber(summary.order_status_total ?? 0) }}
                </div>
                <div class="ddc-donut-center-label">Total Orders</div>
              </div>
            </div>
            <div class="ddc-legend ddc-legend--grid">
              <div
                v-for="row in summary.order_status || []"
                :key="row.key"
                class="ddc-legend-row"
              >
                <span class="ddc-legend-left">
                  <span
                    class="ddc-dot"
                    :style="{ background: row.color }"
                  />
                  {{ row.label }}
                </span>
                <span class="ddc-legend-pct">
                  {{ formatNumber(row.count) }}
                  <span class="ddc-legend-sub">({{ row.pct }}%)</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Top Kota Berdasarkan Jumlah Orders</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-city-list ddc-card-body">
            <div
              v-for="city in summary.top_cities || []"
              :key="city.city"
              class="ddc-city-row"
            >
              <p class="ddc-city-name">{{ city.city }}</p>
              <div class="ddc-city-bar">
                <span :style="{ width: `${cityBarWidth(city.orders)}%` }" />
              </div>
              <p class="ddc-city-count">{{ formatNumber(city.orders) }}</p>
            </div>
            <div
              v-if="!(summary.top_cities || []).length"
              class="ddc-empty"
            >
              Belum ada data kota.
            </div>
          </div>
        </section>
      </div>

      <!-- Mini row -->
      <div class="ddc-row-mini">
        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Verified vs Unverified Customers</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-verified-body ddc-card-body">
            <div class="ddc-chart-wrap ddc-chart-wrap--verified">
              <Chart
                type="doughnut"
                :data="verifiedChartData"
                :options="verifiedChartOptions"
                class="h-full w-full"
              />
            </div>
            <div class="ddc-legend">
              <div class="ddc-legend-row">
                <span class="ddc-legend-left">
                  <span
                    class="ddc-dot"
                    style="background: #16a34a"
                  />
                  Verified
                </span>
                <span class="ddc-legend-pct">
                  {{ formatNumber(summary.verified?.verified ?? 0) }}
                  <span class="ddc-legend-sub">({{ summary.verified?.verified_pct ?? 0 }}%)</span>
                </span>
              </div>
              <div class="ddc-legend-row">
                <span class="ddc-legend-left">
                  <span
                    class="ddc-dot"
                    style="background: #cbd5e1"
                  />
                  Unverified
                </span>
                <span class="ddc-legend-pct">
                  {{ formatNumber(summary.verified?.unverified ?? 0) }}
                  <span class="ddc-legend-sub">({{ summary.verified?.unverified_pct ?? 0 }}%)</span>
                </span>
              </div>
            </div>
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Metode Pembayaran</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-pay-grid">
            <div
              v-for="pay in summary.payment_methods || []"
              :key="pay.key"
              class="ddc-pay-tile"
            >
              <span
                class="ddc-pay-icon"
                :style="{ background: pay.color }"
                aria-hidden="true"
              >
                <i :class="pay.icon" />
              </span>
              <div class="ddc-pay-meta">
                <p class="ddc-pay-label">{{ pay.label }}</p>
                <p class="ddc-pay-pct">{{ pay.pct }}%</p>
              </div>
            </div>
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">
              Ringkasan Performa ({{ summary.performance?.month_label || '—' }})
            </h2>
          </div>
          <div class="ddc-perf-list">
            <div
              v-for="item in perfItems"
              :key="item.key"
              class="ddc-perf-item"
            >
              <div>
                <p class="ddc-perf-label">{{ item.label }}</p>
                <p class="ddc-perf-value">{{ item.value }}</p>
                <p class="ddc-perf-trend">
                  <i
                    class="pi pi-arrow-up"
                    aria-hidden="true"
                  />
                  {{ formatChange(item.change) }}
                </p>
              </div>
              <DashSparkline
                :points="item.spark"
                :color="item.color"
              />
            </div>
          </div>
        </section>
      </div>

      <!-- Extra: bar chart + goals + rating -->
      <div class="ddc-row-extra">
        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Pesanan per Hari dalam Minggu</h2>
          </div>
          <div class="ddc-chart-wrap ddc-chart-wrap--bar">
            <Chart
              type="bar"
              :data="weekdayChartData"
              :options="weekdayChartOptions"
              class="h-full w-full"
            />
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Target Periode</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Detail</a>
          </div>
          <div class="ddc-goal-list">
            <div
              v-for="goal in summary.period_goals || []"
              :key="goal.key"
              class="ddc-goal-item"
            >
              <div class="ddc-goal-head">
                <p class="ddc-goal-label">{{ goal.label }}</p>
                <p class="ddc-goal-pct">{{ goal.pct }}%</p>
              </div>
              <ProgressBar
                :value="Math.min(100, Number(goal.pct) || 0)"
                :show-value="false"
                :style="{ '--p-progressbar-value-background': goal.color }"
              />
              <p class="ddc-goal-meta">
                {{ formatGoalValue(goal.current, goal.unit) }}
                /
                {{ formatGoalValue(goal.target, goal.unit) }}
              </p>
            </div>
            <div
              v-if="!(summary.period_goals || []).length"
              class="ddc-empty"
            >
              Belum ada target periode.
            </div>
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Distribusi Rating Pelanggan</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-rating-list">
            <div
              v-for="row in summary.rating_distribution || []"
              :key="row.stars"
              class="ddc-rating-row"
            >
              <span class="ddc-rating-stars">
                {{ row.stars }}
                <i
                  class="pi pi-star-fill"
                  aria-hidden="true"
                />
              </span>
              <div class="ddc-rating-track">
                <span :style="{ width: `${ratingBarWidth(row.pct)}%` }" />
              </div>
              <p class="ddc-rating-count">{{ formatNumber(row.count) }}</p>
            </div>
            <div
              v-if="!(summary.rating_distribution || []).length"
              class="ddc-empty"
            >
              Belum ada data rating.
            </div>
          </div>
        </section>
      </div>

      <!-- Bottom row -->
      <div class="ddc-row-bottom">
        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Recent Orders</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-table-wrap">
            <table class="ddc-table">
              <thead>
                <tr>
                  <th>Order Number</th>
                  <th>Customer</th>
                  <th>Order Date</th>
                  <th>Total Amount</th>
                  <th>Status</th>
                  <th>Payment</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="row in summary.recent_orders || []"
                  :key="row.order_number"
                >
                  <td>
                    <a
                      href="#"
                      class="ddc-order-link"
                      @click.prevent
                    >{{ row.order_number }}</a>
                  </td>
                  <td>{{ row.customer_name }}</td>
                  <td class="ddc-muted">{{ formatDate(row.order_date) }}</td>
                  <td class="ddc-num">{{ formatCurrency(row.total_amount) }}</td>
                  <td><DashStatusTag :status="row.status" /></td>
                  <td class="ddc-muted">{{ paymentMethodLabel(row.payment_method) }}</td>
                </tr>
                <tr v-if="!(summary.recent_orders || []).length">
                  <td
                    colspan="6"
                    class="ddc-empty"
                  >
                    Belum ada pesanan.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="ddc-card-foot">
            Menampilkan {{ summary.recent_orders_meta?.shown ?? 0 }} dari
            {{ formatNumber(summary.recent_orders_meta?.total_in_period ?? 0) }} orders
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Top Customers</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-table-wrap">
            <table class="ddc-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Company</th>
                  <th>Location</th>
                  <th>Total Spent</th>
                  <th>Rating</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, idx) in summary.top_customers || []"
                  :key="`${row.name}-${idx}`"
                >
                  <td>
                    <div class="ddc-cust-cell">
                      <img
                        class="ddc-avatar"
                        :src="row.avatar_url || 'https://i.pravatar.cc/100?u=fallback'"
                        :alt="row.name"
                      >
                      <span>{{ row.name }}</span>
                    </div>
                  </td>
                  <td class="ddc-muted">{{ row.company || '—' }}</td>
                  <td class="ddc-muted">{{ row.city || '—' }}</td>
                  <td class="ddc-num">{{ formatCurrency(row.total_spent) }}</td>
                  <td><DashStarRating :model-value="row.rating" /></td>
                </tr>
                <tr v-if="!(summary.top_customers || []).length">
                  <td
                    colspan="5"
                    class="ddc-empty"
                  >
                    Belum ada data pelanggan.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="ddc-card">
          <div class="ddc-card-head">
            <h2 class="ddc-card-title">Upcoming Follow-ups</h2>
            <a
              href="#"
              class="ddc-card-link"
              @click.prevent
            >Lihat semua</a>
          </div>
          <div class="ddc-follow-list">
            <div
              v-for="(item, idx) in summary.follow_ups || []"
              :key="`${item.title}-${idx}`"
              class="ddc-follow-item"
            >
              <span
                class="ddc-follow-icon"
                :class="`ddc-follow-icon--${item.tone || 'blue'}`"
                aria-hidden="true"
              >
                <i :class="item.icon || 'pi pi-calendar'" />
              </span>
              <div class="ddc-follow-body">
                <p class="ddc-follow-title">{{ item.title }}</p>
                <p class="ddc-follow-desc">{{ item.description }}</p>
                <p class="ddc-follow-date">
                  {{ formatDate(item.due_date) }}
                  <strong v-if="item.due_relative">({{ item.due_relative }})</strong>
                </p>
              </div>
            </div>
            <div
              v-if="!(summary.follow_ups || []).length"
              class="ddc-empty"
            >
              Tidak ada follow-up terjadwal.
            </div>
          </div>
        </section>
      </div>
    </template>

    <div
      v-else
      class="ddc-empty"
    >
      Data dashboard belum tersedia.
    </div>
  </div>
</template>
