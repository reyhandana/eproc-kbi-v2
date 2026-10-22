<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useAuthStore } from '@/stores/auth';
import BcListView from './components/BcListView.vue';
import './stage-beauty-contest.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'stage-beauty-contest';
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
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Ref daftar agar bisa dimuat ulang saat modul turunan menyimpan. */
const listRef = ref(null);

// ============================================================
// LIFECYCLE
// ============================================================
/** Muat ulang daftar setelah setup/ruang kerja/berita acara menyimpan sesuatu. */
function onSaved() {
  void listRef.value?.reload?.();
}
onMounted(() => {
  window.addEventListener('fw:beauty-contest-saved', onSaved);
  window.addEventListener('fw:beauty-contest-ba-saved', onSaved);
});
onUnmounted(() => {
  window.removeEventListener('fw:beauty-contest-saved', onSaved);
  window.removeEventListener('fw:beauty-contest-ba-saved', onSaved);
});
</script>

<template>
  <div class="module-stage-beauty-contest">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <BcListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @error="(msg) => (pageError = msg)"
    />
  </div>
</template>
