<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AlurSistemView from './components/AlurSistemView.vue';
import './master-alur-sistem.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'master-alur-sistem';

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman (AppPageAlert); diisi oleh view list. */
const pageError = ref('');
</script>

<template>
  <div class="module-master-alur-sistem">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <AlurSistemView :module-id="MODULE_ID" @error="(msg) => (pageError = msg)" />
  </div>
</template>
