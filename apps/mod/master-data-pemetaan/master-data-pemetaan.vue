<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Card from 'primevue/card';
import PemetaanView from './components/PemetaanView.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-pemetaan';
</script>

<template>
  <div class="module-master-data-pemetaan" style="font-size: var(--fw-font-size-md)">
    <Card>
      <template #title>
        <div class="emp-card-head flex flex-wrap align-items-center justify-content-between gap-2 w-full">
          <span class="inline-flex align-items-center gap-2">
            <i class="ti ti-link" aria-hidden="true" />
            Pemetaan Metode–Tahap
          </span>
        </div>
      </template>
      <template #subtitle>
        Pilih metode di kiri, lalu atur urutan, kewajiban, dan visibilitas tahap di kanan.
      </template>
      <template #content>
        <PemetaanView :module-id="MODULE_ID" />
      </template>
    </Card>
  </div>
</template>

<style scoped>
.emp-card-head {
  width: 100%;
}
</style>
