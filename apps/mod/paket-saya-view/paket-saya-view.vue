<script setup>
import { computed } from 'vue';
import { useModulesStore } from '@/stores/modules';
import SayaDetailView from './components/SayaDetailView.vue';
import './paket-saya-view.css';

const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-saya-view';
const modulesStore = useModulesStore();

/** Gabungkan payload tab dan prop. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? props.payload : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab && t.module_id === MODULE_ID);
  const fromTab = tab?.payload && typeof tab.payload === 'object' ? tab.payload : {};
  return { ...fromTab, ...fromProps };
}

/** PK paket. */
const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim());

/** Tutup tab lalu kembali ke daftar. */
async function goBack() {
  const from = String(resolvePayload().from_module_id ?? 'paket-saya').trim() || 'paket-saya';
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(from);
}
</script>

<template>
  <div class="module-paket-saya-view pp-portal">
    <SayaDetailView
      v-if="paketId"
      :module-id="MODULE_ID"
      :paket-id="paketId"
      breadcrumb-group="Vendor"
      breadcrumb-current="Paket Saya"
      @back="goBack"
    />
  </div>
</template>
