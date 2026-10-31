<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import Button from 'primevue/button';
import { useVendorComplianceEdit } from '@/composables/useVendorComplianceEdit';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useVendorEdit } from '@/composables/useVendorEdit';
import { useVendorProfileView } from '@/composables/useVendorProfileView';
import { useVendorUsulanEdit } from '@/composables/useVendorUsulanEdit';
import { useAuthStore } from '@/stores/auth';
import VendorListView from './components/VendorListView.vue';
import './vendor.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + pembuka tab
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
/** Konteks jabatan untuk staf internal (manajemen daftar). */
const workCtx = useActorWorkContext(MODULE_ID);
const {
  jabatanOptions,
  activeUserJabatanId,
  workContextError,
  workContextReady,
  needsJabatanPicker,
  withWorkContext,
  loadJabatanOptions,
  setActiveUserJabatanId,
} = workCtx;
/** Opsi Select jabatan aktif. */
const jabatanSelect = computed(() =>
  jabatanOptions.value.map((j) => ({
    label: String(j.label ?? j.jabatan_nama ?? 'Jabatan'),
    value: String(j.user_jabatan_id),
  })),
);
/** Akun internal punya daftar; akun vendor langsung ke profil sendiri. */
const canList = computed(() => can('vendor_list'));
/** Payload API internal menyertakan user_jabatan_id bila punya hak daftar. */
function api(option, action, data = {}) {
  const payload = canList.value ? withWorkContext(data) : data;
  return module(MODULE_ID, option, action, payload);
}
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openVendorEdit } = useVendorEdit(MODULE_ID);
/** Entry baru lewat usulan unit (satu pintu; draft tidak tampil di manajemen sampai disetujui). */
const { openUsulanCreate } = useVendorUsulanEdit(MODULE_ID);
const { openVendorComplianceEdit } = useVendorComplianceEdit(MODULE_ID);
/** Detail penyedia dibuka sebagai tab modul sendiri. */
const { openVendorProfileView } = useVendorProfileView(MODULE_ID);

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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || MODULE_ID);
/** Subjudul = description; kosong = disembunyikan. */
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
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Sedang menjalankan aksi dari daftar. */
const saving = ref(false);
/** Muat opsi jabatan selesai (sukses atau gagal). */
const jabatanBootDone = ref(false);

/** Dialog tolak verifikasi dari daftar + pemberitahuan massal. */
const showReject = ref(false);
const showBlast = ref(false);
/** Penyedia yang sedang ditolak dari daftar. */
const verifyRow = ref(null);
/** Alasan penolakan. */
const rejectForm = reactive({ alasan: '' });
/** Isi pemberitahuan massal. */
const blastForm = reactive({ judul: '', pesan: '' });

// ============================================================
// AKSI DAFTAR
// ============================================================
/** Muat ulang daftar setelah data penyedia berubah. */
function reloadList() {
  void listRef.value?.reload?.();
}

/** Beri tahu tab profil yang terbuka agar memuat ulang, dan segarkan daftar. */
function notifySaved(id) {
  window.dispatchEvent(new CustomEvent('fw:vendor-saved', { detail: { vendor_id: id } }));
}

/** Ajukan verifikasi setelah konfirmasi (dari daftar). */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan verifikasi?',
    `Data "${row.vendor_nama}" akan dikirim untuk diverifikasi dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await api('vendor', 'submit', { vendor_id: row.vendor_id });
    toast.success(res.message || 'Penyedia diajukan.');
    notifySaved(row.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus vendor draft setelah konfirmasi. */
async function handleDelete(row) {
  const ok = await confirmDelete('Hapus penyedia?', `Penyedia "${row.vendor_nama}" akan dihapus.`);
  if (!ok) return;
  try {
    const res = await api('vendor', 'delete', { vendor_id: row.vendor_id });
    toast.success(res.message || 'Penyedia dihapus.');
    notifySaved(row.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Verifikasi sederhana (DRT): setujui langsung setelah konfirmasi. */
async function handleVerifyApprove(row) {
  const ok = await confirm('Verifikasi penyedia?', `"${row.vendor_nama}" akan diverifikasi dan berstatus Aktif.`, 'Ya, verifikasi');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await api('vendor', 'verify', { vendor_id: row.vendor_id, decision: 'approved' });
    toast.success(res?.message || 'Penyedia berhasil diverifikasi.');
    notifySaved(row.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka dialog tolak (alasan wajib). */
function openReject(row) {
  verifyRow.value = row;
  rejectForm.alasan = '';
  showReject.value = true;
}

/** Kirim penolakan verifikasi sederhana. */
async function submitReject() {
  if (rejectForm.alasan.trim() === '') {
    toast.warning('Alasan penolakan wajib diisi.');
    return;
  }
  saving.value = true;
  try {
    const res = await api('vendor', 'verify', {
      vendor_id: verifyRow.value.vendor_id,
      decision: 'rejected',
      vendor_verifikasi_alasan: rejectForm.alasan,
    });
    toast.success(res?.message || 'Penyedia ditolak.');
    showReject.value = false;
    notifySaved(verifyRow.value.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka panel tinjauan kelengkapan. */
function openCompliance(row) {
  openVendorComplianceEdit(row);
}

/** Kirim pemberitahuan massal ke penyedia aktif. */
async function sendBlast() {
  saving.value = true;
  try {
    const res = await api('vendor_blast', 'send', {
      vendor_blast_judul: blastForm.judul,
      vendor_blast_pesan: blastForm.pesan,
    });
    toast.success(res?.message || 'Pemberitahuan terkirim.');
    showBlast.value = false;
    blastForm.judul = '';
    blastForm.pesan = '';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat ulang daftar; buka tab profil bila form meminta lanjut ke detail. */
function onVendorSaved(ev) {
  if (ev?.detail?.open_detail && ev?.detail?.vendor_id) {
    openVendorProfileView({
      vendor_id: ev.detail.vendor_id,
      vendor_nama: ev.detail.vendor_nama,
    });
  }
  reloadList();
}

/** Muat ulang daftar setelah sanksi dicatat atau dicabut. */
function onBlacklistSaved() {
  reloadList();
}

/** Akun vendor (tanpa hak daftar): buka profil sendiri di tab terpisah. */
async function bootOwn() {
  if (canList.value) return;
  try {
    const res = await api('data', 'list', {});
    const meta = res?.result?.result ?? res?.result ?? {};
    const ownId = meta.own_vendor_id ?? null;
    if (ownId) {
      openVendorProfileView({ vendor_id: ownId, vendor_nama: 'Profil penyedia', can_back: false });
    } else {
      pageError.value = 'Akun ini belum terhubung ke data penyedia.';
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
/** Ganti jabatan → muat ulang daftar. */
function onJabatanChange(id) {
  setActiveUserJabatanId(id);
  reloadList();
}

onMounted(async () => {
  if (canList.value) {
    const ok = await loadJabatanOptions();
    jabatanBootDone.value = true;
    if (!ok) {
      pageError.value = workContextError.value || 'Konteks jabatan tidak tersedia.';
    }
  } else {
    void bootOwn();
  }
  window.addEventListener('fw:vendor-saved', onVendorSaved);
  window.addEventListener('fw:vendor-blacklist-saved', onBlacklistSaved);
});

watch(canList, (list) => {
  if (list && !workContextReady.value) {
    void loadJabatanOptions();
  }
});

onUnmounted(() => {
  window.removeEventListener('fw:vendor-saved', onVendorSaved);
  window.removeEventListener('fw:vendor-blacklist-saved', onBlacklistSaved);
});
</script>

<template>
  <div class="module-vendor">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>

    <VendorListView
      v-if="canList && jabatanBootDone && (workContextReady || needsJabatanPicker)"
      ref="listRef"
      :fetch-enabled="workContextReady"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :with-work-context="withWorkContext"
      :needs-jabatan-picker="needsJabatanPicker"
      :jabatan-select="jabatanSelect"
      :active-user-jabatan-id="activeUserJabatanId"
      @add="openUsulanCreate({ title: 'Usulan Vendor', user_jabatan_id: activeUserJabatanId })"
      @jabatan-change="onJabatanChange"
      @view="openVendorProfileView"
      @edit="openVendorEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @verify-approve="handleVerifyApprove"
      @verify-reject="openReject"
      @compliance="openCompliance"
      @blast="showBlast = true"
      @error="(msg) => (pageError = msg)"
    />

    <AppModalDialog v-model:visible="showReject" variant="danger" icon="pi pi-times-circle" title="Tolak penyedia" :subtitle="verifyRow?.vendor_nama" size="md">
      <div class="vd-form">
        <label for="vd-reject-alasan">Alasan penolakan <span class="pld-req">*</span></label>
        <Textarea id="vd-reject-alasan" v-model="rejectForm.alasan" rows="3" class="w-full" />
        <small class="vd-hint">Penyedia dapat memperbaiki data lalu mengajukan ulang.</small>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showReject = false" />
        <Button label="Tolak" severity="danger" :loading="saving" @click="submitReject" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showBlast" variant="primary" icon="pi pi-megaphone" title="Pemberitahuan ke penyedia" subtitle="Dikirim ke semua penyedia aktif" size="md">
      <div class="vd-form">
        <label for="vd-bl-judul">Judul</label>
        <InputText id="vd-bl-judul" v-model="blastForm.judul" class="w-full" />
        <label for="vd-bl-pesan">Isi pesan</label>
        <Textarea id="vd-bl-pesan" v-model="blastForm.pesan" rows="4" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBlast = false" />
        <Button label="Kirim" icon="pi pi-send" :loading="saving" @click="sendBlast" />
      </template>
    </AppModalDialog>
  </div>
</template>
