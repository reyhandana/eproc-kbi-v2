<script setup>
/**
 * Empat kartu KPI di list Customer Management.
 */
defineProps({
  /** Payload dari customer.stats. */
  stats: { type: Object, default: null },
  /** Formatter angka (dari useUtils). */
  formatNumber: { type: Function, required: true },
  /** Formatter mata uang (dari useUtils). */
  formatCurrency: { type: Function, required: true },
});
</script>

<template>
  <div class="drc-kpi-grid">
    <div class="drc-kpi-card">
      <span class="drc-kpi-icon drc-kpi-icon--blue" aria-hidden="true"><i class="ti ti-users" /></span>
      <div class="min-w-0">
        <p class="drc-kpi-label">Total Customers</p>
        <p class="drc-kpi-value">{{ formatNumber(stats?.total_customers ?? 0) }}</p>
      </div>
    </div>
    <div class="drc-kpi-card">
      <span class="drc-kpi-icon drc-kpi-icon--green" aria-hidden="true"><i class="ti ti-user-plus" /></span>
      <div class="min-w-0">
        <p class="drc-kpi-label">Active Customers</p>
        <p class="drc-kpi-value">{{ formatNumber(stats?.active_customers ?? 0) }}</p>
      </div>
    </div>
    <div class="drc-kpi-card">
      <span class="drc-kpi-icon drc-kpi-icon--purple" aria-hidden="true"><i class="ti ti-circle-check" /></span>
      <div class="min-w-0">
        <p class="drc-kpi-label">Verified Customers</p>
        <p class="drc-kpi-value">{{ formatNumber(stats?.verified_customers ?? 0) }}</p>
      </div>
    </div>
    <div class="drc-kpi-card">
      <span class="drc-kpi-icon drc-kpi-icon--gold" aria-hidden="true"><i class="ti ti-currency-dollar" /></span>
      <div class="min-w-0">
        <p class="drc-kpi-label">Total Revenue</p>
        <p class="drc-kpi-value">{{ formatCurrency(stats?.total_revenue ?? 0) }}</p>
      </div>
    </div>
  </div>
</template>
