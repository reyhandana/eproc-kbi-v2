<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref } from 'vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import VendorUserFormDialog from './components/VendorUserFormDialog.vue';
import VendorUserListView from './components/VendorUserListView.vue';
import '../_shared/eprocMasterPage.css';
import './vendor-user.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-user';

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + toast + konfirmasi hapus
const { module } = useApi();
const toast = useToast();
const { confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'User Vendor');
/** Subjudul = description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb. */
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
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Ref list untuk reload. */
const listRef = ref(null);
/** Dialog form terbuka. */
const showForm = ref(false);
/** Mode form create|edit. */
const formMode = ref('create');
/** Baris yang diubah. */
const editRow = ref(null);
/** Prefill vendor_id saat tambah dari baris penyedia. */
const presetVendorId = ref('');
/** Sedang menyimpan. */
const saving = ref(false);
/** Galat di dalam dialog. */
const formError = ref('');

// ============================================================
// HANDLERS
// ============================================================
/** Buka dialog tambah (opsional prefill vendor dari baris). */
function openCreate(payload) {
  formMode.value = 'create';
  editRow.value = null;
  presetVendorId.value = String(payload?.vendor_id ?? '').trim();
  formError.value = '';
  showForm.value = true;
}

/** Buka dialog ubah. */
function openEdit(row) {
  formMode.value = 'edit';
  editRow.value = row;
  presetVendorId.value = '';
  formError.value = '';
  showForm.value = true;
}

/** Simpan insert/update dari dialog. */
async function handleSave(payload) {
  saving.value = true;
  formError.value = '';
  try {
    if (formMode.value === 'edit') {
      await module(MODULE_ID, 'data', 'update', payload);
      toast.success('Pasangan diperbarui.');
    } else {
      const res = await module(MODULE_ID, 'data', 'insert', payload);
      toast.success(res.message || 'Pasangan ditambahkan.');
    }
    showForm.value = false;
    await listRef.value?.reload?.();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Konfirmasi lalu lepas pasangan. */
async function handleDelete(row) {
  const label = `${row.nama || row.username} · ${row.vendor_nama}`;
  const count = Number(row.user_count ?? 0);
  const lastLink = count <= 1;
  const status = String(row.vendor_status ?? '').toLowerCase();
  let detail = `Lepas tautan ${label}? Akun pengguna tidak dinonaktifkan.`;
  if (lastLink && status !== 'draft') {
    detail += ' Ini pasangan terakhir penyedia — login portal vendor tidak akan punya badan usaha sampai Anda menambah pasangan baru.';
  }
  const ok = await confirmDelete('Lepas pasangan?', detail);
  if (!ok) return;
  try {
    await module(MODULE_ID, 'data', 'delete', { vendor_user_id: row.vendor_user_id });
    toast.success('Pasangan dilepas.');
    await listRef.value?.reload?.();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}
</script>

<template>
  <div class="module-vendor-user">
    <AppPageAlert v-if="pageError" :message="pageError" class="m-3" @close="pageError = ''" />

    <VendorUserListView
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="openCreate"
      @edit="openEdit"
      @delete="handleDelete"
      @error="pageError = $event"
    />

    <VendorUserFormDialog
      v-model:visible="showForm"
      :mode="formMode"
      :module-id="MODULE_ID"
      :row="editRow"
      :preset-vendor-id="presetVendorId"
      :saving="saving"
      :error="formError"
      @save="handleSave"
    />
  </div>
</template>
