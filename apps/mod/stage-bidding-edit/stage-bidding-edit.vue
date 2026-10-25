<script setup>
/**
 * Tab form pemeriksaan Bidding (panitia) — dibuka dari stage-bidding / kertas kerja.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import SphWizard from './components/SphWizard.vue';
import './stage-bidding-edit.css';

const props = defineProps({
  /** Payload openModule: paket_tahap_id, vendor_id. */
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-bidding-edit';
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Error halaman. */
const pageError = ref('');
/** Wizard selalu terbuka di tab ini. */
const wizardVisible = ref(true);

/** Gabungkan prop + payload tab/modal. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromProps);
}

/** paket_tahap_id dari payload. */
const paketTahapId = computed(() => String(resolvePayload().paket_tahap_id ?? '').trim());
/** vendor_id yang diperiksa. */
const vendorId = computed(() => String(resolvePayload().vendor_id ?? '').trim());

/** Validasi payload. */
function validate() {
  pageError.value = '';
  if (!paketTahapId.value || !vendorId.value) {
    pageError.value = 'Paket tahap dan penyedia wajib dipilih untuk pemeriksaan.';
  }
}

/** Tutup tab setelah selesai. */
function onChanged() {
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab && t.module_id === MODULE_ID);
  if (tab) modulesStore.closeTab?.(tab.id);
}

watch(() => [props.payload?.paket_tahap_id, props.payload?.vendor_id], () => validate());
onMounted(() => validate());
</script>

<template>
  <div class="module-stage-bidding-edit">
    <AppPageAlert v-if="pageError" :message="pageError" />
    <div v-else-if="!paketTahapId || !vendorId" class="sbe-loading">
      <ProgressSpinner style="width: 2rem; height: 2rem" />
    </div>
    <template v-else>
      <header class="sbe-head">
        <div>
          <h2>Pemeriksaan penawaran</h2>
          <p>Verifikasi dokumen, rincian harga, dan keputusan kelengkapan.</p>
        </div>
        <Button label="Tutup" size="small" severity="secondary" outlined @click="onChanged" />
      </header>
      <SphWizard
        v-model:visible="wizardVisible"
        :module-id="MODULE_ID"
        :paket-tahap-id="paketTahapId"
        :vendor-id="vendorId"
        @changed="onChanged"
      />
    </template>
  </div>
</template>
