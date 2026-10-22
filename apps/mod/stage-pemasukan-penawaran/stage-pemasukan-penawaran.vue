<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useAuthStore } from '@/stores/auth';
import PenawaranDetailView from './components/PenawaranDetailView.vue';
import PenawaranListView from './components/PenawaranListView.vue';
import './stage-pemasukan-penawaran.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule (mis. dibuka dari detail paket: paket_tahap_id langsung membuka detail). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-pemasukan-penawaran';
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
/** Judul header = name modul; subjudul = description (kosong = disembunyikan). */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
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
/** Layar aktif: list | detail (dibuka langsung bila payload membawa paket_tahap_id). */
const currentView = ref(props.payload?.paket_tahap_id ? 'detail' : 'list');
/** paket_tahap_id yang sedang dibuka di detail. */
const activeTahapId = ref(String(props.payload?.paket_tahap_id ?? ''));
/** Buka dialog kirim/periksa otomatis di detail (aksi "aksi cepat" dari daftar). */
const autoOpenKirim = ref(false);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Daftar perlu dimuat ulang setelah ada perubahan di detail. */
const listDirty = ref(false);
/** Ref daftar agar bisa reload tanpa remount. */
const listRef = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Buka detail satu pemasukan penawaran; `edit` = langsung buka dialog kirim/periksa. */
function goDetail(row, edit = false) {
  activeTahapId.value = String(row.paket_tahap_id);
  autoOpenKirim.value = edit;
  currentView.value = 'detail';
}

/** Tab yang sudah terbuka menerima payload baru (mis. paket lain dari detail paket) → buka detail paket itu. */
watch(
  () => props.payload?.paket_tahap_id,
  (id) => {
    if (id) goDetail({ paket_tahap_id: id });
  },
);

/** Kembali ke daftar (tetap mounted); muat ulang bila ada perubahan. */
async function goList() {
  currentView.value = 'list';
  pageError.value = '';
  if (listDirty.value) {
    listDirty.value = false;
    await listRef.value?.reload?.();
  }
}
</script>

<template>
  <div class="module-stage-pemasukan-penawaran">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <PenawaranListView
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @view="(row) => goDetail(row)"
      @edit="(row) => goDetail(row, true)"
      @error="(msg) => (pageError = msg)"
    />
    <PenawaranDetailView
      v-if="currentView === 'detail' && activeTahapId"
      :key="activeTahapId"
      :module-id="MODULE_ID"
      :paket-tahap-id="activeTahapId"
      :auto-open-kirim="autoOpenKirim"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @back="goList"
      @changed="listDirty = true"
    />
  </div>
</template>
