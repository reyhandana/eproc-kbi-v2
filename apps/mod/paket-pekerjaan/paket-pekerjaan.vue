<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useAuthStore } from '@/stores/auth';
import ApplyWizard from './components/ApplyWizard.vue';
import PengumumanDetailView from './components/PengumumanDetailView.vue';
import PengumumanListView from './components/PengumumanListView.vue';
import SayaDetailView from './components/SayaDetailView.vue';
import SayaListView from './components/SayaListView.vue';
import './paket-pekerjaan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-pekerjaan';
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
/** Layar aktif: list | detail | apply | saya-detail. */
const currentView = ref('list');
/** Tab daftar aktif: pengumuman | saya. */
const tab = ref('pengumuman');
/** paket_id layar detail/apply/saya-detail. */
const activePaketId = ref('');
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref daftar agar bisa reload tanpa remount. */
const pengumumanRef = ref(null);
const sayaRef = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Kembali ke daftar; muat ulang kedua tab karena status Apply berubah. */
function goList() {
  currentView.value = 'list';
  pageError.value = '';
  void pengumumanRef.value?.reload?.();
  void sayaRef.value?.reload?.();
}

/** Buka detail pengumuman satu paket. */
function goDetail(row) {
  activePaketId.value = String(row.paket_id);
  currentView.value = 'detail';
}

/** Buka wizard Apply. */
function goApply(row) {
  activePaketId.value = String(row.paket_id);
  currentView.value = 'apply';
}

/** Buka detail keikutsertaan di Paket Saya. */
function goSaya(row) {
  activePaketId.value = String(row.paket_id);
  currentView.value = 'saya-detail';
}

/** Apply berhasil: tampilkan Paket Saya dengan detail paket tersebut. */
function onApplied(paketId) {
  activePaketId.value = String(paketId);
  tab.value = 'saya';
  currentView.value = 'saya-detail';
}
</script>

<template>
  <div class="module-paket-pekerjaan">
    <!-- ── Daftar (tetap mounted agar filter tidak hilang) ── -->
    <div v-show="currentView === 'list'" class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <nav class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <template v-if="breadcrumbGroup"><i class="pi pi-angle-right" aria-hidden="true"></i><span>{{ breadcrumbGroup }}</span></template>
        <span class="pl-crumbs-sep">/</span>
        <strong>{{ breadcrumbCurrent }}</strong>
      </nav>
      <header class="pl-head">
        <div class="min-w-0">
          <h1 class="pl-title">{{ moduleTitle }}</h1>
          <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
        </div>
      </header>

      <nav class="pp-tabs" role="tablist" aria-label="Tampilan paket pekerjaan">
        <button type="button" role="tab" class="pp-tab" :class="{ 'pp-tab--on': tab === 'pengumuman' }" :aria-selected="tab === 'pengumuman'" @click="tab = 'pengumuman'">Pengumuman</button>
        <button type="button" role="tab" class="pp-tab" :class="{ 'pp-tab--on': tab === 'saya' }" :aria-selected="tab === 'saya'" @click="tab = 'saya'">Paket Saya</button>
      </nav>

      <PengumumanListView v-show="tab === 'pengumuman'" ref="pengumumanRef" :module-id="MODULE_ID" @view="goDetail" @apply="goApply" @error="(m) => (pageError = m)" />
      <SayaListView v-show="tab === 'saya'" ref="sayaRef" :module-id="MODULE_ID" @view="goSaya" @error="(m) => (pageError = m)" />
    </div>

    <PengumumanDetailView v-if="currentView === 'detail'" :key="activePaketId" :module-id="MODULE_ID" :paket-id="activePaketId" :breadcrumb-group="breadcrumbGroup" :breadcrumb-current="breadcrumbCurrent" @back="goList" @apply="goApply" />
    <ApplyWizard v-if="currentView === 'apply'" :key="activePaketId" :module-id="MODULE_ID" :paket-id="activePaketId" :breadcrumb-group="breadcrumbGroup" :breadcrumb-current="breadcrumbCurrent" @back="goList" @done="onApplied" />
    <SayaDetailView v-if="currentView === 'saya-detail'" :key="activePaketId" :module-id="MODULE_ID" :paket-id="activePaketId" :breadcrumb-group="breadcrumbGroup" :breadcrumb-current="breadcrumbCurrent" @back="goList" />
  </div>
</template>
