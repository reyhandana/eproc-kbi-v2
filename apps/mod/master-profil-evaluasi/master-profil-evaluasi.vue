<script setup>
// ============================================================
// IMPORTS
// ============================================================
import ProfilEvaluasiView from './components/ProfilEvaluasiView.vue';
import '../_shared/eprocMasterPage.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-profil-evaluasi';
</script>

<template>
  <div class="module-master-profil-evaluasi">
    <ProfilEvaluasiView :module-id="MODULE_ID" />
  </div>
</template>
