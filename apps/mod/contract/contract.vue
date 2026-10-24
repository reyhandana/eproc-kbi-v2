<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useContractEdit } from '@/composables/useContractEdit';
import { useContractView } from '@/composables/useContractView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import ContractListView from './components/ContractListView.vue';
import './contract.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract';

/** Payload tab: contract_id + focus_at dari dashboard membuka profil. */
const props = defineProps({
  payload: { type: Object, default: null },
});

/** Dispatcher API + konfirmasi + formatter + pembuka profil dan form. */
const { module } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openContractView } = useContractView(MODULE_ID);
const { openContractEdit } = useContractEdit(MODULE_ID);

// ============================================================
// HEADER MODUL
// ============================================================
/** Cari node modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul header = name modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Pelaksanaan Kontrak');
/** Subjudul = description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => moduleTitle.value);

// ============================================================
// STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Ref daftar agar bisa dimuat ulang. */
const listRef = ref(null);
/** Aktor penyedia (sembunyikan filter vendor). */
const vendorScope = ref(false);

// ============================================================
// MUAT DATA
// ============================================================
/** Lingkup penyedia untuk menyembunyikan filter vendor. */
async function loadBoot() {
  try {
    const boot = await module(MODULE_ID, 'data', 'list', {});
    vendorScope.value = Boolean(boot.result?.vendor_scope);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Aktifkan kontrak dari daftar setelah konfirmasi. */
async function handleActivate(row) {
  const nama = row?.contract_title || row?.contract_nomor || 'kontrak ini';
  const ok = await confirm('Aktifkan kontrak?', `"${nama}" akan berstatus aktif.`, 'Ya, aktifkan');
  if (!ok) return;
  try {
    const res = await module(MODULE_ID, 'contract', 'activate', { contract_id: row.contract_id });
    toast.success(res.message || 'Kontrak diaktifkan.');
    await listRef.value?.reload?.();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/**
 * Muat ulang daftar setelah form atau profil menyimpan.
 * Bila form meminta buka profil, daftar yang membuka tab agar tidak ganda.
 */
function onContractSaved(event) {
  void listRef.value?.reload?.();
  const detail = event?.detail ?? {};
  if (!detail.open_detail) return;
  const contractId = String(detail.contract_id ?? '').trim();
  if (!contractId) return;
  event.preventDefault();
  openContractView({
    contract_id: contractId,
    contract_title: detail.contract_title,
  });
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Deep-link dashboard memakai focus_at agar kontrak yang sama bisa dibuka ulang. */
watch(
  () => props.payload?.focus_at,
  () => {
    const id = String(props.payload?.contract_id ?? '').trim();
    if (!id) return;
    openContractView({
      contract_id: id,
      contract_title: props.payload?.title || props.payload?.contract_title,
      contract_nomor: props.payload?.contract_nomor,
    });
  },
  { immediate: true },
);

onMounted(() => {
  void loadBoot();
  window.addEventListener('fw:contract-saved', onContractSaved);
});

onUnmounted(() => window.removeEventListener('fw:contract-saved', onContractSaved));
</script>

<template>
  <div class="module-contract">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <ContractListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :vendor-scope="vendorScope"
      @view="openContractView"
      @edit="openContractEdit"
      @activate="handleActivate"
      @error="pageError = $event"
    />
  </div>
</template>
