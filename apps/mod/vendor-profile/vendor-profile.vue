<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onActivated, onMounted, onUnmounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useVendorProfileEdit } from '@/composables/useVendorProfileEdit';
import { useAuthStore } from '@/stores/auth';
import NibEditDialog from './components/NibEditDialog.vue';
import PenyediaProfil from './components/PenyediaProfil.vue';
import './vendor-profile.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-profile';

// Dispatcher API + toast + konfirmasi + formatter + pembuka tab editor penyedia
const { module } = useApi();
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openVendorProfileEdit } = useVendorProfileEdit(MODULE_ID);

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
/** Judul modul + grup menu untuk breadcrumb. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

// ============================================================
// STATE
// ============================================================
/** Profil penyedia milik akun (penyedia_get). */
const profil = ref(null);
/** Error muat halaman + spinner + penanda sedang aksi. */
const pageError = ref('');
const loading = ref(false);
const saving = ref(false);
/** Dialog tiket helpdesk. */
const showTiket = ref(false);
const tiketForm = reactive({ judul: '', deskripsi: '' });
/** Dialog ubah/tambah NIB (AppFormDialog + pratinjau PDF). */
const showNibDialog = ref(false);

// ============================================================
// MUAT DATA
// ============================================================
/** Muat profil penyedia sendiri. */
async function loadProfil() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'profil', 'get', {});
    profil.value = res?.result?.result ?? res?.result ?? res;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat ulang setelah editor menyimpan. */
function onVendorSaved() {
  void loadProfil();
}

// ============================================================
// AKSI
// ============================================================
/** Baris NIB pertama (untuk dialog). */
const nibRow = computed(() => {
  const docs = profil.value?.dokumen ?? [];
  return docs.find((x) => x.vendor_dokumen_kategori === 'nib') ?? null;
});
/** Kode KBLI dari detail. */
const kbliCodes = computed(() => {
  const raw = profil.value?.detail?.vendor_kbli;
  return Array.isArray(raw) ? raw.map((k) => String(k)) : [];
});

/**
 * Buka editor: NIB = dialog lokal (UX AppFormDialog + pratinjau);
 * bagian lain = tab `vendor-profile-edit` yang sesuai.
 */
function handleEdit(section) {
  if (!profil.value?.vendor) return;
  if (section === 'nib') {
    showNibDialog.value = true;
    return;
  }
  openVendorProfileEdit(profil.value.vendor, { tab: section });
}

/** Ajukan verifikasi (atau ajukan kembali) setelah konfirmasi. */
async function handleSubmit() {
  const v = profil.value?.vendor;
  if (!v) return;
  const kembali = profil.value.perlu_verifikasi_ulang || v.vendor_status === 'rejected';
  const ok = await confirm(
    kembali ? 'Ajukan kembali?' : 'Ajukan verifikasi?',
    'Data Anda akan dikirim untuk diverifikasi dan tidak dapat diubah sampai ada keputusan.',
    kembali ? 'Ya, ajukan kembali' : 'Ya, ajukan',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'profil', 'submit', { vendor_id: v.vendor_id });
    toast.success(res.message || 'Data diajukan untuk verifikasi.');
    await loadProfil();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Kirim tiket helpdesk. */
async function submitTiket() {
  if (tiketForm.judul.trim() === '') {
    toast.warning('Judul tiket wajib diisi.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'profil', 'tiket_create', {
      vendor_id: profil.value.vendor.vendor_id,
      vendor_tiket_judul: tiketForm.judul,
      vendor_tiket_deskripsi: tiketForm.deskripsi,
      judul: tiketForm.judul,
      deskripsi: tiketForm.deskripsi,
    });
    toast.success(res.message || 'Tiket dibuat.');
    showTiket.value = false;
    tiketForm.judul = '';
    tiketForm.deskripsi = '';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
  void loadProfil();
  window.addEventListener('fw:vendor-profile-saved', onVendorSaved);
});
/** Muat ulang saat tab modul diaktifkan lagi (keep-alive header tabs). */
onActivated(() => {
  void loadProfil();
});
onUnmounted(() => window.removeEventListener('fw:vendor-profile-saved', onVendorSaved));
</script>

<template>
  <div class="module-vendor-profile">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !profil" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <section v-else-if="profil?.belum_terhubung || (profil && !profil.vendor)" class="pl-table-card vp-unlinked">
        <header class="pl-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ moduleTitle }}</h1>
          </div>
        </header>
        <Message severity="warn" :closable="false" class="vp-unlinked-msg">
          {{ profil?.pesan || 'Akun Anda belum terhubung dengan data penyedia. Hubungi pengelola pengadaan.' }}
        </Message>
      </section>

      <PenyediaProfil
        v-else-if="profil?.vendor"
        :module-id="MODULE_ID"
        :breadcrumb-group="breadcrumbGroup"
        :breadcrumb-current="moduleTitle"
        :row="profil"
        :busy="saving"
        @edit="handleEdit"
        @submit="handleSubmit"
        @tiket="showTiket = true"
      />
    </div>

    <AppModalDialog v-model:visible="showTiket" variant="primary" icon="pi pi-ticket" title="Buat tiket helpdesk" subtitle="Sampaikan kendala Anda ke tim pengadaan" size="md">
      <div class="vd-form">
        <label for="pd-tiket-judul">Judul</label>
        <InputText id="pd-tiket-judul" v-model="tiketForm.judul" class="w-full" />
        <label for="pd-tiket-desk">Deskripsi</label>
        <Textarea id="pd-tiket-desk" v-model="tiketForm.deskripsi" rows="4" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showTiket = false" />
        <Button label="Kirim" :loading="saving" @click="submitTiket" />
      </template>
    </AppModalDialog>

    <NibEditDialog
      v-if="profil?.vendor"
      v-model:visible="showNibDialog"
      :module-id="MODULE_ID"
      :vendor-id="String(profil.vendor.vendor_id)"
      :nib="nibRow"
      :kbli="kbliCodes"
      :jenis="profil.jenis_kelengkapan || []"
      @saved="loadProfil"
    />
  </div>
</template>
