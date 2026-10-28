<script setup>
// ============================================================
// IMPORTS
// ============================================================
import '../_shared/eprocMasterPage.css';
import WorkflowListView from './components/WorkflowListView.vue';
import './workflow.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'workflow';
</script>

<template>
  <div class="module-workflow">
    <WorkflowListView :module-id="MODULE_ID" />
  </div>
</template>
