<script setup>
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { usePaketSayaView } from '@/composables/usePaketSayaView';
import { useProcurementProcessVendor } from '@/composables/useProcurementProcessVendor';
import { useAuthStore } from '@/stores/auth';
import SayaListView from './components/SayaListView.vue';
import './paket-saya.css';

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-saya';
const auth = useAuthStore();
const { openPaketSayaView } = usePaketSayaView(MODULE_ID);
const { openProcurementProcessVendor } = useProcurementProcessVendor(MODULE_ID);
const pageError = ref('');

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

const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Paket Saya');
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir: singkatan dalam kurung pada nama modul, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});
</script>

<template>
  <div class="module-paket-saya pp-portal">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <SayaListView
        :module-id="MODULE_ID"
        :module-title="moduleTitle"
        :breadcrumb-group="breadcrumbGroup"
        :breadcrumb-current="breadcrumbCurrent"
        @view="openPaketSayaView"
        @ikuti="openProcurementProcessVendor"
        @error="(m) => (pageError = m)"
      />
    </div>
  </div>
</template>
