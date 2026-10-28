<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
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
/** Konteks jabatan aktif. */
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextError,
  workContextReady,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = useActorWorkContext(MODULE_ID);
/** Opsi Select jabatan. */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** API modul dengan user_jabatan_id. */
function api(option, action, data = {}) {
  return module(MODULE_ID, option, action, withWorkContext(data));
}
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

/** Ganti jabatan aktif lalu muat ulang daftar. */
function onJabatanChange(id) {
  setActiveUserJabatanId(id);
  void listRef.value?.reload?.();
}

/** Buka form create dengan jabatan aktif. */
function handleAdd() {
  openUsulanCreate({ user_jabatan_id: activeUserJabatanId.value });
}

/** Buka form edit dengan jabatan aktif. */
function handleEdit(row) {
  openUsulanEdit({ ...row, user_jabatan_id: activeUserJabatanId.value });
}

/** Ajukan ke onboarding. */
async function handleSubmit(row) {
  try {
    const res = await api('usulan', 'submit', { vendor_id: row.vendor_id });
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
    await api('usulan', 'delete', { vendor_id: row.vendor_id });
    toast.success('Usulan dihapus.');
    await listRef.value?.reload?.();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

onMounted(async () => {
  window.addEventListener('fw:vendor-usulan-saved', onSaved);
  const ok = await loadJabatanOptions();
  if (!ok) {
    pageError.value = workContextError.value || 'Konteks jabatan tidak tersedia.';
  }
});
onUnmounted(() => {
  window.removeEventListener('fw:vendor-usulan-saved', onSaved);
});
</script>

<template>
  <div class="module-vendor-usulan">
    <AppPageAlert v-if="pageError" :message="pageError" class="m-3" @close="pageError = ''" />
    <UsulanListView
      v-if="workContextReady"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :with-work-context="withWorkContext"
      :needs-jabatan-picker="needsJabatanPicker"
      :jabatan-select="jabatanSelect"
      :active-user-jabatan-id="activeUserJabatanId"
      @add="handleAdd"
      @edit="handleEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @error="pageError = $event"
      @jabatan-change="onJabatanChange"
    />
  </div>
</template>
