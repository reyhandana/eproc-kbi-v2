<script setup>
// ============================================================
// IMPORTS
// ============================================================
import AlurSistemView from './components/AlurSistemView.vue';
import '../_shared/eprocMasterPage.css';
import './master-alur-sistem.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-alur-sistem';
</script>

<template>
  <div class="module-master-alur-sistem">
    <AlurSistemView :module-id="MODULE_ID" />
  </div>
</template>
