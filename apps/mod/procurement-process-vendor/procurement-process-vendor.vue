<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Tag from 'primevue/tag';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import ProcessTimeline from './components/ProcessTimeline.vue';
import TahapWorkspace from './components/TahapWorkspace.vue';
import './procurement-process-vendor.css';

// ============================================================
// PROPS
// ============================================================
/** Payload openModule: paket_id (+ judul/kode / from_module_id opsional). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-process-vendor';
/** Modul daftar default untuk kembali. */
const DEFAULT_BACK_MODULE_ID = 'paket-pekerjaan';

const { module } = useApi();
const { formatUserFacingError } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** Bundel proses_get: { paket, tahap, tahap_aktif_id }. */
const data = ref(null);
/** Sedang memuat. */
const loading = ref(false);
/** Pesan error halaman. */
const pageError = ref('');
/** paket_tahap_id yang sedang dibuka di timeline. */
const activeTahapId = ref('');

// ============================================================
// COMPUTED / HELPERS
// ============================================================
/**
 * Gabungkan prop tab + payload tab modul ini di store.
 */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tabs = modulesStore.tabs.filter((t) => t.module_id === MODULE_ID);
  const active = tabs.find((t) => t.id === modulesStore.activeTab);
  const withId = tabs.find((t) => {
    const p = t.payload && typeof t.payload === 'object' ? t.payload : null;
    return p && String(p.paket_id ?? '').trim();
  });
  const fromTab =
    (active?.payload && typeof active.payload === 'object' ? { ...active.payload } : null) ||
    (withId?.payload && typeof withId.payload === 'object' ? { ...withId.payload } : null) ||
    {};
  return Object.assign({}, fromTab, fromProps);
}

/** PK paket dari payload. */
function payloadPaketId(p) {
  if (!p || typeof p !== 'object') return null;
  return String(p.paket_id ?? p.id ?? '').trim() || null;
}

/** Modul sumber untuk tombol kembali. */
function payloadFromModule() {
  return String(resolvePayload()?.from_module_id ?? '').trim() || DEFAULT_BACK_MODULE_ID;
}

/** Tahap yang diminta pemanggil (payload select_tahap_id). */
let pendingTahapId = '';
/** Nilai select_tahap_id terakhir yang sudah ditangkap. */
let seenTahapId = '';

/** Tangkap select_tahap_id baru dari payload. */
function captureRequestedTahap() {
  const id = String(resolvePayload()?.select_tahap_id ?? '').trim();
  if (id && id !== seenTahapId) {
    seenTahapId = id;
    pendingTahapId = id;
  }
}

/** PK paket dari payload. */
const paketId = computed(() => payloadPaketId(resolvePayload()));
/** Header paket. */
const paket = computed(() => data.value?.paket ?? null);
/** Tahapan berurutan. */
const tahap = computed(() => (Array.isArray(data.value?.tahap) ? data.value.tahap : []));
/** Indeks tahap terbuka. */
const activeIndex = computed(() => tahap.value.findIndex((t) => t.paket_tahap_id === activeTahapId.value));
/** Tahap terbuka. */
const activeTahap = computed(() => (activeIndex.value >= 0 ? tahap.value[activeIndex.value] : null));
/** Jumlah tahap selesai/dilewati. */
const doneCount = computed(() => tahap.value.filter((t) => t.status === 'closed' || t.status === 'skipped').length);
/** Persen progres. */
const progressPct = computed(() => (tahap.value.length ? Math.round((doneCount.value / tahap.value.length) * 100) : 0));
/** Label sumber keikutsertaan. */
const sumberLabel = computed(() => {
  const s = String(paket.value?.keikutsertaan_sumber ?? '').toLowerCase();
  if (s === 'undangan') return 'Undangan';
  if (s === 'apply') return 'Apply';
  return s || null;
});

// ============================================================
// HANDLERS
// ============================================================
/**
 * Muat kertas kerja paket.
 * @param {{ select_tahap_id?: string|null }} [opts]
 */
async function loadData(opts = {}) {
  await nextTick();
  const id = payloadPaketId(resolvePayload());
  if (!id) {
    data.value = null;
    return;
  }
  captureRequestedTahap();
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'proses', 'get', { paket_id: id });
    data.value = res?.result?.result ?? res?.result ?? res;
    const prefer = opts?.select_tahap_id ? String(opts.select_tahap_id) : pendingTahapId;
    const list = Array.isArray(data.value?.tahap) ? data.value.tahap : [];
    const ids = new Set(list.map((t) => t.paket_tahap_id));
    pendingTahapId = '';
    if (prefer && ids.has(prefer)) {
      activeTahapId.value = prefer;
    } else if (!ids.has(activeTahapId.value)) {
      activeTahapId.value = data.value?.tahap_aktif_id || list[0]?.paket_tahap_id || '';
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    data.value = null;
  } finally {
    loading.value = false;
  }
}

/** Pindah ke tahap sebelumnya. */
function goPrev() {
  const t = tahap.value[activeIndex.value - 1];
  if (t) activeTahapId.value = t.paket_tahap_id;
}

/** Pindah ke tahap berikutnya. */
function goNext() {
  const t = tahap.value[activeIndex.value + 1];
  if (t) activeTahapId.value = t.paket_tahap_id;
}

/** Tutup tab ini lalu aktifkan modul sumber. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(payloadFromModule());
}

// ============================================================
// WATCHERS & LIFECYCLE
// ============================================================
watch(paketId, (id, prev) => {
  if (id && id !== prev) {
    activeTahapId.value = '';
    void loadData();
  }
});
watch(
  () => props.payload,
  () => {
    if (payloadPaketId(props.payload)) void loadData();
  },
  { deep: true },
);

onMounted(() => void loadData());
</script>

<template>
  <div class="module-procurement-process-vendor pp-portal">
    <div class="pp-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="pp-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !paketId" class="pp-notfound">
        <i class="pi pi-sitemap" aria-hidden="true"></i>
        <p>
          Belum ada paket yang dipilih. Buka dari
          <a href="#" class="pp-notfound-link" @click.prevent="goBack">Paket Saya</a>.
        </p>
      </div>

      <template v-else-if="data && paket">
        <header class="pp-head">
          <div class="pp-head-text">
            <nav class="pp-crumbs" aria-label="Breadcrumb">
              <span>E-PROCUREMENT</span>
              <i class="pi pi-angle-right" aria-hidden="true"></i>
              <span>PENYEDIA</span>
              <i class="pi pi-angle-right" aria-hidden="true"></i>
              <strong>PROSES PENGADAAN</strong>
            </nav>
            <div class="pp-title-row">
              <h1 class="pp-title">Kertas Kerja Penyedia</h1>
              <span class="pp-progress" :title="`${progressPct}% tahapan selesai`">
                <i class="pi pi-flag" aria-hidden="true"></i>{{ doneCount }} / {{ tahap.length }} tahap ({{ progressPct }}%)
              </span>
              <Tag v-if="sumberLabel" :value="sumberLabel" severity="info" />
            </div>
            <p class="pp-kode">
              {{ paket.paket_kode || '—' }}
              <span aria-hidden="true"> · </span>
              {{ paket.paket_judul || '—' }}
              <template v-if="paket.metode_nama"><span aria-hidden="true"> · </span>{{ paket.metode_nama }}</template>
            </p>
          </div>
          <div class="pp-head-actions">
            <Button
              label="Kembali"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              aria-label="Kembali ke daftar paket"
              @click="goBack"
            />
          </div>
        </header>

        <section class="pp-card pp-timeline-card">
          <ProcessTimeline v-model="activeTahapId" :items="tahap" />
        </section>

        <TahapWorkspace
          :tahap="activeTahap"
          :paket="paket"
          :posisi="activeIndex + 1"
          :total="tahap.length"
          :has-prev="activeIndex > 0"
          :has-next="activeIndex >= 0 && activeIndex < tahap.length - 1"
          @prev="goPrev"
          @next="goNext"
        />
      </template>
    </div>
  </div>
</template>
