<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useRequestView } from '@/composables/useRequestView';
import { useAuthStore } from '@/stores/auth';
import MonitoringListView from './components/MonitoringListView.vue';
import './request-monitoring.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-monitoring';

const auth = useAuthStore();
const { openRequestView } = useRequestView(MODULE_ID);

// ============================================================
// HEADER MODUL
// ============================================================
/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const n of nodes) {
    if (!n || typeof n !== 'object') continue;
    if (String(n.module_id ?? '') === id) return n;
    const found = findAuthModuleById(n.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Metadata fw_modules. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Monitoring PR');
/** Subjudul halaman. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb dari segmen menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');

// ============================================================
// HANDLERS
// ============================================================
/** Buka profil PR (baca) di tab request-view. */
function handleView(row) {
  openRequestView({
    request_id: row.request_id,
    request_judul: row.request_judul || row.request_nomor,
  });
}
</script>

<template>
  <div class="module-request-monitoring">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <MonitoringListView
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @view="handleView"
      @error="(m) => (pageError = m)"
    />
  </div>
</template>
