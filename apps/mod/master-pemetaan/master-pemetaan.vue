<script setup>
// ============================================================
// IMPORTS
// ============================================================
import PemetaanView from './components/PemetaanView.vue';
import '../_shared/eprocMasterPage.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-pemetaan';
</script>

<template>
  <div class="module-master-pemetaan">
    <PemetaanView :module-id="MODULE_ID" />
  </div>
</template>
