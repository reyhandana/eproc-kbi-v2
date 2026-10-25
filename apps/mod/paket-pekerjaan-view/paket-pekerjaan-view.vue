<script setup>
import { computed } from 'vue';
import { usePaketPekerjaanEdit } from '@/composables/usePaketPekerjaanEdit';
import { useModulesStore } from '@/stores/modules';
import PengumumanDetailView from './components/PengumumanDetailView.vue';
import './paket-pekerjaan-view.css';

const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-pekerjaan-view';
const modulesStore = useModulesStore();
const { openPaketPekerjaanEdit } = usePaketPekerjaanEdit(MODULE_ID);

/** Gabungkan payload tab dan prop. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? props.payload : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab && t.module_id === MODULE_ID);
  const fromTab = tab?.payload && typeof tab.payload === 'object' ? tab.payload : {};
  return { ...fromTab, ...fromProps };
}

/** PK paket dari payload. */
const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim());

/** Tutup tab lalu kembali ke modul sumber. */
async function goBack() {
  const from = String(resolvePayload().from_module_id ?? 'paket-pekerjaan').trim() || 'paket-pekerjaan';
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(from);
}

/** Lanjut ke wizard Apply. */
function goApply(row) {
  openPaketPekerjaanEdit({
    paket_id: paketId.value,
    judul: row?.judul ?? resolvePayload().judul,
  });
}
</script>

<template>
  <div class="module-paket-pekerjaan-view pp-portal">
    <PengumumanDetailView
      v-if="paketId"
      :module-id="MODULE_ID"
      :paket-id="paketId"
      breadcrumb-group="Vendor"
      breadcrumb-current="Paket Pekerjaan"
      @back="goBack"
      @apply="goApply"
    />
  </div>
</template>
