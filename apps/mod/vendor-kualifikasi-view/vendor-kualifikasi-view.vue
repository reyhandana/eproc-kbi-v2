<script setup>
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import './vendor-kualifikasi-view.css';

const props = defineProps({
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-kualifikasi-view';
const { module } = useApi();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();
const loading = ref(true);
const pageError = ref('');
const profil = ref(null);

function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? props.payload : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab && t.module_id === MODULE_ID);
  const fromTab = tab?.payload && typeof tab.payload === 'object' ? tab.payload : {};
  return { ...fromTab, ...fromProps };
}

const dokumenId = computed(() => String(resolvePayload().vendor_dokumen_id ?? '').trim());
const dokumen = computed(() => {
  const rows = Array.isArray(profil.value?.dokumen) ? profil.value.dokumen : [];
  return rows.find((d) => String(d.vendor_dokumen_id) === dokumenId.value) ?? null;
});

async function load() {
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'kualifikasi', 'get', {});
    profil.value = res?.result?.result ?? res?.result ?? null;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

async function goBack() {
  const from = String(resolvePayload().from_module_id ?? 'vendor-kualifikasi').trim() || 'vendor-kualifikasi';
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(from);
}

onMounted(load);
</script>

<template>
  <div class="module-vendor-kualifikasi-view module-vendor-profile">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <header class="pl-head">
        <div>
          <h1 class="pl-title">{{ dokumen?.vendor_dokumen_nama || 'Dokumen' }}</h1>
          <p class="pl-subtitle">{{ dokumen?.vendor_dokumen_nomor || dokumen?.vendor_dokumen_kategori || '' }}</p>
        </div>
        <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="goBack" />
      </header>
      <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
      <AppDocumentPreview
        v-else
        :url="dokumen?.vendor_dokumen_url || ''"
        :file-name="dokumen?.vendor_dokumen_nama || ''"
      />
    </div>
  </div>
</template>
