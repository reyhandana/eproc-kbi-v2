<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useAuthStore } from '@/stores/auth';
import BcDetailView from './components/BcDetailView.vue';
import BcListView from './components/BcListView.vue';
import './beauty-contest.css';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** Payload pembuka (mis. dari Detail Paket): paket_tahap_id langsung dibuka. */
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'beauty-contest';
const auth = useAuthStore();

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
// ============================================================
/** Cari node modul di pohon boot berdasarkan module_id. */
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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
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

// ============================================================
// STATE
// ============================================================
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Baris yang dibuka di detail. */
const detailRow = ref(null);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Referensi daftar (muat ulang setelah perubahan). */
const listRef = ref(null);
/** Daftar perlu dimuat ulang saat kembali dari detail. */
const listDirty = ref(false);

// ============================================================
// HANDLERS
// ============================================================
/** Buka detail satu sesi. */
function goDetail(row) {
  detailRow.value = row;
  currentView.value = 'detail';
}

/** Kembali ke daftar; muat ulang bila ada perubahan. */
async function goList() {
  currentView.value = 'list';
  detailRow.value = null;
  if (listDirty.value) {
    listDirty.value = false;
    await listRef.value?.reload?.();
  }
}

/** Buka langsung tahap dari payload pembuka (Detail Paket). */
function openFromPayload() {
  const id = String(props.payload?.paket_tahap_id ?? '').trim();
  if (!id) return;
  goDetail({ paket_tahap_id: id, paket_judul: String(props.payload?.title ?? 'Beauty Contest'), paket_status: 'berjalan', sesi_status: null });
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(openFromPayload);
</script>

<template>
  <div class="module-beauty-contest">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <BcListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :paket-id="String(payload?.paket_id ?? '')"
      @view="goDetail"
      @error="(msg) => (pageError = msg)"
    />
    <BcDetailView
      v-if="currentView === 'detail' && detailRow"
      :module-id="MODULE_ID"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :row="detailRow"
      @back="goList"
      @changed="listDirty = true"
    />
  </div>
</template>
