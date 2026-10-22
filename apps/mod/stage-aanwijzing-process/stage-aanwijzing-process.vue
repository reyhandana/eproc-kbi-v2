<script setup>
/**
 * Ruang kerja E-Aanwijzing: bahan, peserta, forum (poll saat berlangsung).
 */
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { METODE_LABEL, STATUS_LABEL } from '../_shared/eprocAanwijzingStageConfig.js';
import BahanPanel from './components/BahanPanel.vue';
import ForumPanel from './components/ForumPanel.vue';
import PesertaPanel from './components/PesertaPanel.vue';
import './stage-aanwijzing-process.css';

const props = defineProps({
  /** Payload tab: paket_id, paket_tahap_id. */
  payload: { type: Object, default: null },
});

const MODULE_ID = 'stage-aanwijzing-process';
/** Interval poll forum saat berlangsung (ms). */
const POLL_MS = 8000;

const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatDate, formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

/** Hasil proses_get. */
const data = ref(null);
const loading = ref(false);
const busy = ref(false);
const pageError = ref('');
/** Timer poll. */
let pollTimer = null;

/** Gabungkan payload tab/prop. */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, fromTab, fromProps);
}

const paketId = computed(() => String(resolvePayload().paket_id ?? '').trim() || null);
const paket = computed(() => data.value?.paket ?? null);
const tahap = computed(() => data.value?.tahap ?? null);
const aw = computed(() => data.value?.aanwijzing ?? null);
const bahan = computed(() => data.value?.bahan ?? []);
const hadir = computed(() => data.value?.hadir ?? []);
const forum = computed(() => data.value?.forum ?? []);
const metodeLabel = computed(() => (aw.value?.metode ? METODE_LABEL[aw.value.metode] || aw.value.metode : '—'));
const canTanya = computed(() => can('aanwijzing_tanya_insert'));
const canJawab = computed(() => can('aanwijzing_jawab'));

/** Muat bundel; `diam` = tanpa spinner (poll). */
async function load(diam = false) {
  await nextTick();
  const p = resolvePayload();
  const id = String(p.paket_id ?? '').trim();
  if (!id) {
    data.value = null;
    return;
  }
  if (!diam) {
    loading.value = true;
    pageError.value = '';
  }
  try {
    const res = await module(MODULE_ID, 'proses', 'get', {
      paket_id: id,
      paket_tahap_id: p.paket_tahap_id || undefined,
    });
    data.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    if (!diam) {
      pageError.value = formatUserFacingError(e);
      data.value = null;
    }
  } finally {
    if (!diam) loading.value = false;
  }
}

/** Atur poll saat status berlangsung. */
function syncPoll() {
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (String(aw.value?.status || '') === 'berlangsung') {
    pollTimer = setInterval(() => {
      if (!document.hidden) void load(true);
    }, POLL_MS);
  }
}

watch(aw, () => syncPoll(), { deep: true });

/** Kirim pertanyaan forum. */
async function onTanya(teks) {
  if (!aw.value?.aanwijzing_id) return;
  busy.value = true;
  try {
    await module(MODULE_ID, 'aanwijzing', 'tanya_insert', {
      aanwijzing_id: aw.value.aanwijzing_id,
      pertanyaan: teks,
    });
    toast.success('Pertanyaan terkirim.');
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Jawab butir forum. */
async function onJawab(payload) {
  busy.value = true;
  try {
    await module(MODULE_ID, 'aanwijzing', 'jawab', payload);
    toast.success('Jawaban disimpan.');
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Tutup tab. */
function onClose() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

/** Tanggal singkat. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y_JAM') : '—';
}

onMounted(() => {
  void load().then(() => syncPoll());
});
onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});
watch(paketId, () => {
  void load().then(() => syncPoll());
});
</script>

<template>
  <div class="module-stage-aanwijzing-process">
    <div class="sap-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="sap-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-else-if="!paketId" class="sap-empty-page">
        <i class="pi pi-desktop" aria-hidden="true"></i>
        <p>Buka E-Aanwijzing dari kertas kerja tahap Aanwijzing.</p>
      </div>

      <template v-else-if="data && aw">
        <header class="sap-hero">
          <div>
            <span class="sap-eyebrow">E-Aanwijzing · {{ metodeLabel }}</span>
            <h2>{{ paket?.paket_judul || 'Aanwijzing' }}</h2>
            <p class="sap-muted">
              {{ paket?.paket_kode || '—' }}
              <span aria-hidden="true"> · </span>
              {{ aw.nomor || 'Tanpa nomor' }}
              <span aria-hidden="true"> · </span>
              {{ tgl(aw.mulai) }} – {{ tgl(aw.selesai) }}
            </p>
          </div>
          <div class="sap-hero-actions">
            <Tag :value="STATUS_LABEL[aw.status] || aw.status || '—'" />
            <Button label="Tutup" severity="secondary" outlined size="small" @click="onClose" />
            <Button label="Muat ulang" icon="pi pi-refresh" size="small" text :loading="loading" @click="() => load()" />
          </div>
        </header>

        <div class="sap-grid">
          <BahanPanel :items="bahan" />
          <PesertaPanel :items="hadir" />
        </div>
        <ForumPanel
          :items="forum"
          :can-tanya="canTanya"
          :can-jawab="canJawab"
          :busy="busy"
          @tanya="onTanya"
          @jawab="onJawab"
        />
        <p v-if="aw.status === 'berlangsung'" class="sap-live-hint">
          Forum diperbarui otomatis setiap beberapa detik selama acara berlangsung.
        </p>
      </template>
    </div>
  </div>
</template>
