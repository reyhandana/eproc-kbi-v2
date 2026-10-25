<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useVendorUsulanEdit } from '@/composables/useVendorUsulanEdit';
import { useAuthStore } from '@/stores/auth';
import UsulanListView from './components/UsulanListView.vue';
import '../_shared/eprocMasterPage.css';
import './vendor-usulan.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul. */
const MODULE_ID = 'vendor-usulan';

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openUsulanCreate, openUsulanEdit } = useVendorUsulanEdit(MODULE_ID);

// ============================================================
// HEADER
// ============================================================
/** Cari modul di pohon boot. */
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

/** Metadata modul. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Usulan Vendor');
/** Subjudul. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb akhir. */
const breadcrumbCurrent = computed(() => moduleTitle.value);

// ============================================================
// STATE
// ============================================================
/** Error halaman. */
const pageError = ref('');
/** Ref list. */
const listRef = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Muat ulang setelah simpan dari tab edit. */
function onSaved() {
  void listRef.value?.reload?.();
}

/** Ajukan ke onboarding. */
async function handleSubmit(row) {
  try {
    const res = await module(MODULE_ID, 'usulan', 'submit', { vendor_id: row.vendor_id });
    toast.success(res.message || 'Usulan diajukan.');
    await listRef.value?.reload?.();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Hapus draft. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus usulan?', `"${row.vendor_nama}" akan dihapus.`);
  if (!ok) return;
  try {
    await module(MODULE_ID, 'usulan', 'delete', { vendor_id: row.vendor_id });
    toast.success('Usulan dihapus.');
    await listRef.value?.reload?.();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

onMounted(() => {
  window.addEventListener('fw:vendor-usulan-saved', onSaved);
});
onUnmounted(() => {
  window.removeEventListener('fw:vendor-usulan-saved', onSaved);
});
</script>

<template>
  <div class="module-vendor-usulan">
    <AppPageAlert v-if="pageError" :message="pageError" class="m-3" @close="pageError = ''" />
    <UsulanListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="openUsulanCreate()"
      @edit="openUsulanEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @error="pageError = $event"
    />
  </div>
</template>
