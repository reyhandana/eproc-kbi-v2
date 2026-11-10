<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqView } from '@/composables/useProcReqView';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import ProcessTimeline from './components/ProcessTimeline.vue';
import RingkasanDialog from './components/RingkasanDialog.vue';
import TahapWorkspace from './components/TahapWorkspace.vue';
import './procurement-process.css';

// ============================================================
// PROPS
// ============================================================
/** Payload openModule: paket_id (+ judul/kode opsional). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-process';
/** Tujuan kembali bila kertas kerja dibuka tanpa modul asal. */
const LIST_MODULE_ID = 'procurement-request';

// API + formatter + store tab
const { module } = useApi();
const { formatUserFacingError } = useUtils();
const { openProcReqView } = useProcReqView(MODULE_ID);
const auth = useAuthStore();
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
/** paket_tahap_id yang sedang dibuka di tab timeline. */
const activeTahapId = ref('');
/** Area gulir halaman. */
const pageRef = ref(null);
/** Kartu alur tahap. */
const timelineRef = ref(null);
/** Kartu sudah menempel di tepi atas. */
const timelineStuck = ref(false);
/** Dialog Ringkasan Pengadaan (panduan PIC) terbuka. */
const showRingkasan = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/**
 * Gabungkan prop tab + payload tab modul ini di store.
 * Keep-alive: pane bisa mount sebelum activeTab berpindah — utamakan props.payload.
 */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  // Tab aktif dulu; bila belum, cari tab procurement-process yang punya id.
  const tabs = modulesStore.tabs.filter((t) => t.module_id === MODULE_ID);
  const active = tabs.find((t) => t.id === modulesStore.activeTab);
  const withId = tabs.find((t) => {
    const p = t.payload && typeof t.payload === 'object' ? t.payload : null;
    return p && String(p.paket_id ?? p.proc_req_id ?? '').trim();
  });
  const fromTab =
    (active?.payload && typeof active.payload === 'object' ? { ...active.payload } : null) ||
    (withId?.payload && typeof withId.payload === 'object' ? { ...withId.payload } : null) ||
    {};
  return Object.assign({}, fromTab, fromProps);
}

/** PK paket dari payload (`paket_id` atau alias `proc_req_id`). */
function payloadPaketId(p) {
  if (!p || typeof p !== 'object') return null;
  return String(p.paket_id ?? p.proc_req_id ?? p.id ?? '').trim() || null;
}

/** Tahap yang diminta pemanggil (payload `select_tahap_id`); dipakai sekali agar tidak menimpa navigasi user. */
let pendingTahapId = '';
/** Nilai `select_tahap_id` terakhir yang sudah ditangkap dari payload (deteksi permintaan baru). */
let seenTahapId = '';

/** Tangkap `select_tahap_id` baru dari payload menjadi permintaan satu kali. */
function captureRequestedTahap() {
  const id = String(resolvePayload()?.select_tahap_id ?? '').trim();
  if (id && id !== seenTahapId) {
    seenTahapId = id;
    pendingTahapId = id;
  }
}

/** PK paket dari payload. */
const paketId = computed(() => payloadPaketId(resolvePayload()));
/** Modul yang membuka kertas kerja ini. */
const fromModuleId = computed(() => String(resolvePayload().from_module_id ?? '').trim() || LIST_MODULE_ID);
/** Nama modul asal untuk tombol kembali. */
const backLabel = computed(() => {
  const node = findAuthModuleById(auth.modules, fromModuleId.value);
  const name = String(node?.name ?? '').trim();
  return name || 'Paket Pengadaan';
});
/** Header paket. */
const paket = computed(() => data.value?.paket ?? null);
/** Ringkasan paket untuk panduan PIC. */
const ringkasan = computed(() => data.value?.ringkasan ?? null);
/** Tahapan berurutan. */
const tahap = computed(() => (Array.isArray(data.value?.tahap) ? data.value.tahap : []));
/** Indeks tahap terbuka. */
const activeIndex = computed(() => tahap.value.findIndex((t) => t.paket_tahap_id === activeTahapId.value));
/** Tahap terbuka. */
const activeTahap = computed(() => (activeIndex.value >= 0 ? tahap.value[activeIndex.value] : null));
/** Jumlah tahap selesai/dilewati (untuk ringkasan progres). */
const doneCount = computed(() => tahap.value.filter((t) => t.status === 'closed' || t.status === 'skipped').length);
/** Persen progres tahapan. */
const progressPct = computed(() => (tahap.value.length ? Math.round((doneCount.value / tahap.value.length) * 100) : 0));

// ============================================================
// HANDLERS
// ============================================================
/**
 * Muat kertas kerja paket.
 * @param {{ select_tahap_id?: string|null }} [opts] Preferensi tahap setelah muat ulang.
 */
async function loadData(opts = {}) {
  // nextTick: pastikan prop tab / activeTab store sudah settle.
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
    // Permintaan tahap dari payload hanya berlaku sekali (setelah data termuat).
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

/** Refresh dari workspace (skip/sisip/buka/tutup) dengan opsi pilih tahap. */
function onWorkspaceChanged(payload) {
  void loadData(payload && typeof payload === 'object' ? payload : {});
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

/** Buka detail paket (modul view) dari kertas kerja. */
function openDetail() {
  if (!paket.value) return;
  openProcReqView({
    proc_req_id: paket.value.paket_id,
    proc_req_judul: paket.value.paket_judul,
    proc_req_nomor: paket.value.paket_kode,
  });
}

/** Tandai kartu alur saat posisi atasnya sudah menyentuh tepi area gulir. */
function syncTimelineStick() {
  const page = pageRef.value;
  const card = timelineRef.value;
  if (!page || !card) {
    timelineStuck.value = false;
    return;
  }
  const stuck = card.getBoundingClientRect().top <= page.getBoundingClientRect().top + 1;
  if (timelineStuck.value !== stuck) timelineStuck.value = stuck;
}

/** Cari modul di pohon boot (nama menu = `fw_modules.name`). */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, id);
    if (found) return found;
  }
  return null;
}

/** Id paket pada payload tab, bila tab itu milik satu record. */
function tabRecordId(payload) {
  if (!payload || typeof payload !== 'object') return '';
  return String(payload.paket_id ?? payload.proc_req_id ?? payload.id ?? '').trim();
}

/** Tab asal yang masih terbuka; utamakan yang membawa paket yang sama. */
function findSourceTab(targetId, currentTabId) {
  const want = String(paketId.value || '').trim();
  const candidates = modulesStore.tabs.filter((t) => t.module_id === targetId && t.id !== currentTabId);
  if (!candidates.length) return null;
  if (want) {
    const matched = candidates.find((t) => tabRecordId(t.payload) === want);
    if (matched) return matched;
  }
  const plain = candidates.find((t) => !tabRecordId(t.payload));
  if (plain) return plain;
  return candidates.length === 1 && !want ? candidates[0] : null;
}

/** Tutup tab ini lalu kembali ke modul yang membukanya. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const target = fromModuleId.value || LIST_MODULE_ID;
  const source = findSourceTab(target, tabId);
  if (tabId) modulesStore.closeTab(tabId);
  if (source) {
    modulesStore.activeTab = source.id;
    return;
  }
  if (target === 'procurement-paket-view' && paket.value?.paket_id) {
    openProcReqView({
      proc_req_id: paket.value.paket_id,
      proc_req_judul: paket.value.paket_judul,
      proc_req_nomor: paket.value.paket_kode,
    });
    return;
  }
  await modulesStore.openModule(target);
}

// ============================================================
// WATCHERS & LIFECYCLE
// ============================================================
/** Muat ulang saat id payload tiba / berganti (keep-alive / race activeTab). */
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

onMounted(() => {
  void loadData();
  pageRef.value?.addEventListener('scroll', syncTimelineStick, { passive: true });
  window.addEventListener('resize', syncTimelineStick);
});
onUnmounted(() => {
  pageRef.value?.removeEventListener('scroll', syncTimelineStick);
  window.removeEventListener('resize', syncTimelineStick);
});
watch(data, async () => {
  await nextTick();
  syncTimelineStick();
});
</script>

<template>
  <div class="module-procurement-process">
    <div ref="pageRef" class="pp-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !data" class="pp-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !paketId" class="pp-notfound">
        <i class="pi pi-play-circle" aria-hidden="true"></i>
        <p>
          Belum ada paket yang dipilih. Buka dari
          <a href="#" class="pp-notfound-link" @click.prevent="goBack">{{ backLabel }}</a>.
        </p>
      </div>

      <template v-else-if="data && paket">
        <!-- ── Header ── -->
        <header class="pp-head">
          <div class="pp-head-text">
            <nav class="pp-crumbs" aria-label="Breadcrumb">
              <span>PENGADAAN</span>
              <i class="pi pi-angle-right" aria-hidden="true"></i>
              <span>PAKET PENGADAAN</span>
              <i class="pi pi-angle-right" aria-hidden="true"></i>
              <strong>PROSES PENGADAAN</strong>
            </nav>
            <div class="pp-title-row">
              <h1 class="pp-title">Kertas Kerja Pengadaan</h1>
              <span class="pp-progress" :title="`${progressPct}% tahapan selesai`">
                <i class="pi pi-flag" aria-hidden="true"></i>{{ doneCount }} / {{ tahap.length }} tahap ({{ progressPct }}%)
              </span>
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
              :label="backLabel"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              :aria-label="`Kembali ke ${backLabel}`"
              @click="goBack"
            />
            <Button label="Ringkasan" icon="pi pi-compass" severity="secondary" outlined size="small" aria-label="Buka ringkasan pengadaan" @click="showRingkasan = true" />
            <Button label="Detail Paket" icon="pi pi-eye" severity="secondary" outlined size="small" @click="openDetail" />
          </div>
        </header>

        <!-- ── Timeline tahapan (tab) ── -->
        <section ref="timelineRef" class="pp-card pp-timeline-card" :class="{ 'pp-timeline-card--stuck': timelineStuck }">
          <ProcessTimeline v-model="activeTahapId" :items="tahap" />
        </section>

        <!-- ── Kertas kerja tahap terpilih ── -->
        <TahapWorkspace
          :tahap="activeTahap"
          :paket="paket"
          :tahap-list="tahap"
          :posisi="activeIndex + 1"
          :total="tahap.length"
          :has-prev="activeIndex > 0"
          :has-next="activeIndex >= 0 && activeIndex < tahap.length - 1"
          @prev="goPrev"
          @next="goNext"
          @changed="onWorkspaceChanged"
        />

        <RingkasanDialog v-model:visible="showRingkasan" :paket="paket" :ringkasan="ringkasan" @open-detail="openDetail" />
      </template>
    </div>
  </div>
</template>
