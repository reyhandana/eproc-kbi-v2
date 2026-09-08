<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Card from 'primevue/card';
import ProfilEvaluasiView from './components/ProfilEvaluasiView.vue';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-data-profil-evaluasi';
</script>

<template>
  <div class="module-master-data-profil-evaluasi" style="font-size: var(--fw-font-size-md)">
    <Card>
      <template #title>
        <div class="emp-card-head flex flex-wrap align-items-center justify-content-between gap-2 w-full">
          <span class="inline-flex align-items-center gap-2">
            <i class="ti ti-chart-dots" aria-hidden="true" />
            Profil Evaluasi
          </span>
        </div>
      </template>
      <template #subtitle>
        Susun profil dari katalog formula, atur komponen berbobot, dan tetapkan default pada metode atau jenis pengadaan.
      </template>
      <template #content>
        <ProfilEvaluasiView :module-id="MODULE_ID" />
      </template>
    </Card>
  </div>
</template>

<style scoped>
.emp-card-head {
  width: 100%;
}
</style>
