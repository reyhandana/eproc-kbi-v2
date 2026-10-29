<script setup>
/**
 * Tab form kirim/revisi penawaran vendor — dibuka dari paket-pekerjaan / procurement-process-vendor.
 */
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import SphFormDialog from './components/SphFormDialog.vue';
import './vendor-bidding-edit.css';

const props = defineProps({
  /** Payload: paket_tahap_id, bidding_ronde_id (opsional — diambil dari get). */
  payload: { type: Object, default: null },
});

/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-bidding-edit';
const { module, moduleWithFiles } = useApi();
const { formatUserFacingError } = useUtils();
const toast = useToast();
const modulesStore = useModulesStore();

/** Hasil penawaran_get (peran penyedia). */
const data = ref(null);
/** Spinner. */
const loading = ref(true);
/** Error halaman. */
const pageError = ref('');
/** Error di dialog. */
const dlgError = ref('');
/** Sedang simpan. */
const saving = ref(false);
/** Dialog form. */
const dlgVisible = ref(true);

/** Gabungkan payload. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromProps);
}

/** paket_tahap_id. */
const paketTahapId = computed(() => String(resolvePayload().paket_tahap_id ?? '').trim());
/** Ronde yang bisa dikirim (payload atau dari data). */
const ronde = computed(() => {
  const id = String(resolvePayload().bidding_ronde_id ?? '').trim();
  const list = Array.isArray(data.value?.ronde) ? data.value.ronde : [];
  if (id) return list.find((r) => String(r.bidding_ronde_id) === id) || list.find((r) => r.bisa_kirim) || null;
  return list.find((r) => r.bisa_kirim) || list[0] || null;
});

/** Payload result. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Muat detail tahap (own-data vendor). */
async function load() {
  pageError.value = '';
  if (!paketTahapId.value) {
    pageError.value = 'Tahap Bidding belum dipilih.';
    loading.value = false;
    return;
  }
  loading.value = true;
  try {
    data.value = unwrap(await module(MODULE_ID, 'penawaran', 'get', { paket_tahap_id: paketTahapId.value }));
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

/** Unggah dokumen. */
async function uploadDokumen(file) {
  const res = unwrap(
    await moduleWithFiles(MODULE_ID, 'penawaran', 'dokumen_upload', { paket_tahap_id: paketTahapId.value }, { file }),
  );
  return { url: String(res?.url ?? ''), nama: res?.nama };
}

/** Impor rincian. */
async function importRincian(file) {
  const res = unwrap(
    await moduleWithFiles(MODULE_ID, 'penawaran', 'rincian_import', { paket_tahap_id: paketTahapId.value }, { file }),
  );
  return Array.isArray(res?.baris) ? res.baris : [];
}

/** Template rincian. */
async function unduhTemplate() {
  try {
    const res = unwrap(await module(MODULE_ID, 'penawaran', 'rincian_template', { paket_tahap_id: paketTahapId.value }));
    const bin = atob(String(res?.base64 ?? ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = res?.file_name || 'template-rincian-harga.xlsx';
    a.click();
    URL.revokeObjectURL(url);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Kirim penawaran. */
async function kirim(values) {
  dlgError.value = '';
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'penawaran', 'submit', {
      paket_tahap_id: paketTahapId.value,
      bidding_ronde_id: ronde.value?.bidding_ronde_id,
      ...values,
    });
    toast.success(res?.message || 'Penawaran dikirim.');
    const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab && t.module_id === MODULE_ID);
    if (tab) modulesStore.closeTab?.(tab.id);
  } catch (e) {
    dlgError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

watch(() => props.payload?.paket_tahap_id, () => load());
onMounted(() => load());
</script>

<template>
  <div class="module-vendor-bidding-edit">
    <AppPageAlert v-if="pageError" :message="pageError" />
    <div v-else-if="loading" class="vbe-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
    <template v-else>
      <header class="vbe-head">
        <div>
          <h2>Kirim / revisi penawaran</h2>
          <p>{{ data?.paket?.paket_judul || 'Bidding' }}</p>
        </div>
        <Button label="Batal" size="small" severity="secondary" outlined @click="dlgVisible = false" />
      </header>
      <Message v-if="!ronde" severity="warn" :closable="false">Tidak ada ronde yang dapat dikirim saat ini.</Message>
      <SphFormDialog
        v-else
        v-model:visible="dlgVisible"
        :ronde="ronde"
        :error="dlgError"
        :saving="saving"
        :upload="uploadDokumen"
        :item-paket="data?.item_paket || []"
        :import-rincian="importRincian"
        :unduh-template="unduhTemplate"
        :kelengkapan="data?.kelengkapan_unggah || []"
        @save="kirim"
      />
    </template>
  </div>
</template>
