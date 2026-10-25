<script setup>
import { computed } from 'vue';
import { usePaketSayaView } from '@/composables/usePaketSayaView';
import { useModulesStore } from '@/stores/modules';
import ApplyWizard from './components/ApplyWizard.vue';
import './paket-pekerjaan-edit.css';

const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-pekerjaan-edit';
const modulesStore = useModulesStore();
const { openPaketSayaView } = usePaketSayaView(MODULE_ID);

/** Gabungkan payload tab dan prop. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? props.payload : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab && t.module_id === MODULE_ID);
  const fromTab = tab?.payload && typeof tab.payload === 'object' ? tab.payload : {};
  return { ...fromTab, ...fromProps };
}

/** PK paket yang di-apply. */
const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim());

/** Tutup wizard. */
function goBack() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Apply berhasil: buka detail Paket Saya. */
function onDone(id) {
  const judul = String(resolvePayload().judul ?? '').trim();
  goBack();
  openPaketSayaView({ paket_id: id || paketId.value, paket_judul: judul });
}
</script>

<template>
  <div class="module-paket-pekerjaan-edit pp-portal">
    <ApplyWizard
      v-if="paketId"
      :module-id="MODULE_ID"
      :paket-id="paketId"
      breadcrumb-group="Vendor"
      breadcrumb-current="Apply"
      @back="goBack"
      @done="onDone"
    />
  </div>
</template>
