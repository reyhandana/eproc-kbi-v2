<script setup>
/**
 * Orkestrator daftar tahap Pengumuman — buka proses / modal ubah.
 */
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import { useStagePengumumanEdit } from '@/composables/useStagePengumumanEdit';
import { useAuthStore } from '@/stores/auth';
import PengumumanListView from './components/PengumumanListView.vue';
import './stage-pengumuman.css';

defineProps({
  /** Payload openModule (opsional). */
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-pengumuman';
const auth = useAuthStore();
const { openProcurementProcess } = useProcurementProcess(MODULE_ID);
const { openStagePengumumanEdit } = useStagePengumumanEdit(MODULE_ID);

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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

/** Error muat halaman. */
const pageError = ref('');
/** Ref daftar untuk reload. */
const listRef = ref(null);

/** Buka kertas kerja proses. */
function onProcess(row) {
  openProcurementProcess(row);
}

/** Buka modal ubah pengumuman. */
function onEdit(row) {
  openStagePengumumanEdit(row);
}
</script>

<template>
  <div class="module-stage-pengumuman">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <PengumumanListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @edit="onEdit"
      @process="onProcess"
      @error="(msg) => (pageError = msg)"
    />
  </div>
</template>
