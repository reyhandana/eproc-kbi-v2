<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import BlacklistDetailDialog from './components/BlacklistDetailDialog.vue';
import BlacklistFormDialog from './components/BlacklistFormDialog.vue';
import BlacklistListView from './components/BlacklistListView.vue';
import BlacklistRevokeDialog from './components/BlacklistRevokeDialog.vue';
import '../_shared/eprocMasterPage.css';
import './vendor-blacklist.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-blacklist';

const props = defineProps({
  /** Payload tab: prefill dari modul vendor. */
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();

// ============================================================
// HEADER MODUL
// ============================================================
/** Cari node modul di pohon boot. */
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
/** Judul header. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Daftar Hitam');
/** Subjudul. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

// ============================================================
// STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Ref daftar untuk reload. */
const listRef = ref(null);
/** Dialog catat terbuka. */
const showForm = ref(false);
/** Prefill penyedia. */
const presetVendorId = ref('');
/** Nama prefill. */
const presetVendorNama = ref('');
/** Sedang menyimpan. */
const saving = ref(false);
/** Galat di dalam dialog catat/cabut. */
const formError = ref('');
/** Detail terbuka. */
const showDetail = ref(false);
/** Baris detail. */
const detailRow = ref(null);
/** Dialog cabut terbuka. */
const showRevoke = ref(false);
/** Baris yang akan dicabut. */
const revokeRow = ref(null);

// ============================================================
// HANDLERS
// ============================================================
/** Buka form catat, opsional prefill penyedia. */
function openCreate(payload) {
  presetVendorId.value = String(payload?.vendor_id ?? '').trim();
  presetVendorNama.value = String(payload?.vendor_nama ?? '').trim();
  formError.value = '';
  showForm.value = true;
}

/** Muat satu catatan lalu tampilkan. */
async function openDetail(row) {
  try {
    const res = await module(MODULE_ID, 'blacklist', 'get', {
      vendor_blacklist_id: row.vendor_blacklist_id,
    });
    detailRow.value = res.result?.result ?? res.result;
    showDetail.value = true;
    pageError.value = '';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

/** Buka dialog cabut. */
function openRevoke(row) {
  revokeRow.value = row;
  formError.value = '';
  showRevoke.value = true;
}

/** Simpan catatan baru. */
async function handleSave(payload) {
  saving.value = true;
  formError.value = '';
  try {
    const res = await module(MODULE_ID, 'blacklist', 'insert', payload);
    toast.success(res.message || 'Penyedia masuk daftar hitam.');
    showForm.value = false;
    window.dispatchEvent(new CustomEvent('fw:vendor-blacklist-saved', {
      detail: { vendor_id: payload.vendor_id },
    }));
    await listRef.value?.reload?.();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Cabut sanksi yang masih berlaku. */
async function handleRevoke(payload) {
  saving.value = true;
  formError.value = '';
  try {
    const res = await module(MODULE_ID, 'blacklist', 'revoke', payload);
    toast.success(res.message || 'Daftar hitam dicabut.');
    showRevoke.value = false;
    showDetail.value = false;
    window.dispatchEvent(new CustomEvent('fw:vendor-blacklist-saved', {
      detail: { vendor_id: revokeRow.value?.vendor_id },
    }));
    await listRef.value?.reload?.();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Dari detail vendor: buka form bila diminta. */
watch(() => props.payload, (p) => {
  if (p?.open_form && p.vendor_id) openCreate(p);
}, { immediate: true });
</script>

<template>
  <div class="module-vendor-blacklist">
    <AppPageAlert v-if="pageError" :message="pageError" class="m-3" @close="pageError = ''" />

    <BlacklistListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="openCreate"
      @open="openDetail"
      @revoke="openRevoke"
      @error="pageError = $event"
    />

    <BlacklistFormDialog
      v-model:visible="showForm"
      :module-id="MODULE_ID"
      :preset-vendor-id="presetVendorId"
      :preset-vendor-nama="presetVendorNama"
      :saving="saving"
      :error="formError"
      @save="handleSave"
    />

    <BlacklistDetailDialog
      v-model:visible="showDetail"
      :row="detailRow"
      :can-revoke="can('blacklist_revoke')"
      @revoke="openRevoke"
    />

    <BlacklistRevokeDialog
      v-model:visible="showRevoke"
      :row="revokeRow"
      :saving="saving"
      :error="formError"
      @save="handleRevoke"
    />
  </div>
</template>
