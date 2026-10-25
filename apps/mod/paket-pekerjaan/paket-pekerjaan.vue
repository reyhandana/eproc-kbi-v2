<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { usePaketPekerjaanEdit } from '@/composables/usePaketPekerjaanEdit';
import { usePaketPekerjaanView } from '@/composables/usePaketPekerjaanView';
import { useAuthStore } from '@/stores/auth';
import PengumumanListView from './components/PengumumanListView.vue';
import './paket-pekerjaan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-pekerjaan';
const auth = useAuthStore();
const { openPaketPekerjaanView } = usePaketPekerjaanView(MODULE_ID);
const { openPaketPekerjaanEdit } = usePaketPekerjaanEdit(MODULE_ID);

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
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref daftar agar bisa reload tanpa remount. */
const pengumumanRef = ref(null);

// ============================================================
// NAVIGASI
// ============================================================
/** Buka detail pengumuman. */
function goDetail(row) {
  openPaketPekerjaanView(row);
}

/** Buka wizard Apply. */
function goApply(row) {
  openPaketPekerjaanEdit(row);
}
</script>

<template>
  <div class="module-paket-pekerjaan pp-portal">
    <!-- ── Daftar (tetap mounted agar filter tidak hilang) ── -->
    <div class="pl-page">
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

      <PengumumanListView ref="pengumumanRef" :module-id="MODULE_ID" @view="goDetail" @apply="goApply" @error="(m) => (pageError = m)" />
    </div>
  </div>
</template>
