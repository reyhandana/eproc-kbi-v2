<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useAuthStore } from '@/stores/auth';
import RkapListView from './components/RkapListView.vue';
import './plan-rkap.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan-rkap';
/** Sesi login; judul halaman dibaca dari pohon modul boot. */
const auth = useAuthStore();

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
// ============================================================
/** Cari node modul di pohon boot berdasarkan module_id. */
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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Rencana Anggaran (RKAP)');
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
</script>

<template>
  <div class="module-plan-rkap">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
    <RkapListView
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @error="(msg) => (pageError = msg)"
    />
  </div>
</template>
