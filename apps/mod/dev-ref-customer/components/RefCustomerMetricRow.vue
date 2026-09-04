<script setup>
/**
 * Lima kartu metrik di halaman Customer Detail.
 */
import { computed } from 'vue';
import { paymentMethodLabel } from '../helpers.ts';

const props = defineProps({
  /** Detail pelanggan + agregat dari customer.get. */
  customer: { type: Object, default: null },
  /** Formatter mata uang. */
  formatCurrency: { type: Function, required: true },
  /** Formatter tanggal tampilan. */
  formatDate: { type: Function, required: true },
});

/** Caption relatif untuk pesanan terakhir. */
const lastOrderCaption = computed(() => {
  const raw = props.customer?.last_order_date;
  if (!raw) return 'Belum ada pesanan';
  const d = new Date(`${String(raw).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return 'Terbaru';
  const today = new Date();
  const t0 = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const d0 = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((t0 - d0) / 86400000);
  if (diff === 0) return 'Hari ini';
  if (diff === 1) return '1 hari lalu';
  if (diff > 1) return `${diff} hari lalu`;
  if (diff === -1) return 'Besok';
  return `${Math.abs(diff)} hari ke depan`;
});
</script>

<template>
  <div class="drc-metric-grid">
    <div class="drc-metric-card">
      <span class="drc-kpi-icon drc-kpi-icon--blue" aria-hidden="true"><i class="ti ti-shopping-cart" /></span>
      <div class="min-w-0">
        <p class="drc-metric-label">Total Pesanan</p>
        <p class="drc-metric-value">{{ customer?.order_count ?? customer?.total_orders ?? 0 }}</p>
      </div>
    </div>
    <div class="drc-metric-card">
      <span class="drc-kpi-icon drc-kpi-icon--green" aria-hidden="true"><i class="ti ti-wallet" /></span>
      <div class="min-w-0">
        <p class="drc-metric-label">Total Belanja</p>
        <p class="drc-metric-value">{{ formatCurrency(customer?.total_spent_orders ?? customer?.total_spent ?? 0) }}</p>
      </div>
    </div>
    <div class="drc-metric-card">
      <span class="drc-kpi-icon drc-kpi-icon--purple" aria-hidden="true"><i class="ti ti-chart-bar" /></span>
      <div class="min-w-0">
        <p class="drc-metric-label">Rata-rata Pesanan</p>
        <p class="drc-metric-value">{{ formatCurrency(customer?.average_order_value ?? 0) }}</p>
      </div>
    </div>
    <div class="drc-metric-card">
      <span class="drc-kpi-icon drc-kpi-icon--gold" aria-hidden="true"><i class="ti ti-calendar" /></span>
      <div class="min-w-0">
        <p class="drc-metric-label">Pesanan Terakhir</p>
        <p class="drc-metric-value">{{ customer?.last_order_date ? formatDate(customer.last_order_date) : '—' }}</p>
        <p class="drc-metric-caption">{{ lastOrderCaption }}</p>
      </div>
    </div>
    <div class="drc-metric-card">
      <span class="drc-kpi-icon drc-kpi-icon--green" aria-hidden="true"><i class="ti ti-credit-card" /></span>
      <div class="min-w-0">
        <p class="drc-metric-label">Metode Bayar Favorit</p>
        <p class="drc-metric-value drc-metric-value--sm">
          {{ customer?.preferred_payment ? paymentMethodLabel(customer.preferred_payment) : '—' }}
        </p>
      </div>
    </div>
  </div>
</template>
