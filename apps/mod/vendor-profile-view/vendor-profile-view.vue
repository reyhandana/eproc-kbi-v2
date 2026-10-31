<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useVendorBlacklist } from '@/composables/useVendorBlacklist';
import { useVendorComplianceEdit } from '@/composables/useVendorComplianceEdit';
import { useVendorEdit } from '@/composables/useVendorEdit';
import {
  clearPendingVendorProfileView,
  peekPendingVendorProfileView,
  peekSessionVendorProfileView,
} from '@/composables/useVendorProfileView';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import VendorProfileBody from './components/VendorProfileBody.vue';
import './vendor-profile-view.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule — sumber PK multi-instance. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor-profile-view';
/** Modul daftar tujuan tombol kembali. */
const LIST_MODULE_ID = 'vendor';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + pembuka tab
const { module } = useApi();
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const { openVendorEdit } = useVendorEdit(MODULE_ID);
const { openVendorBlacklist } = useVendorBlacklist(MODULE_ID);
const { openVendorComplianceEdit } = useVendorComplianceEdit(MODULE_ID);
const auth = useAuthStore();
const modulesStore = useModulesStore();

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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Detail Penyedia');
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());

// ============================================================
// STATE
// ============================================================
/**
 * Gabungkan prop tab + cadangan memory/session + payload tab aktif di store.
 * Prop kadang belum terbaca di tick pertama.
 */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const pending = peekPendingVendorProfileView();
  const session = peekSessionVendorProfileView();
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab = tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object' ? { ...tab.payload } : {};
  return Object.assign({}, session || {}, pending || {}, fromTab, fromProps);
}

/** PK penyedia dari payload yang sudah digabung. */
const vendorId = computed(() => String(resolvePayload().vendor_id ?? '').trim() || null);
/** Modul sumber pembuka tab. */
const fromModuleId = computed(() => String(resolvePayload().from_module_id ?? '').trim());
/** Tombol kembali disembunyikan untuk akun penyedia yang langsung membuka data sendiri. */
const canBack = computed(() => resolvePayload().can_back !== false);
/** Sedang memuat bundel detail. */
const loading = ref(false);
/** Sedang menjalankan aksi. */
const busy = ref(false);
/** Error muat detail. */
const pageError = ref('');
/** Bundel vendor_get. */
const detail = ref(null);
/** Tampilkan keadaan kosong bila tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !vendorId.value);

/** Dialog aksi profil. */
const showReject = ref(false);
const showSkor = ref(false);
const showTiket = ref(false);
/** Alasan penolakan verifikasi sederhana. */
const rejectForm = reactive({ alasan: '' });
/** Nilai kinerja 0–100. */
const skorForm = reactive({ predikat: 'Baik', kualitas: 80, ketepatan: 80, pelayanan: 80 });
/** Tiket helpdesk baru. */
const tiketForm = reactive({ judul: '', deskripsi: '' });

// ============================================================
// API
// ============================================================
/** Panggil dispatcher modul ini. */
function api(option, action, data = {}) {
  return module(MODULE_ID, option, action, data);
}

/** Muat bundel profil penyedia. */
async function loadProfile() {
  if (!vendorId.value) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await api('vendor', 'get', { vendor_id: vendorId.value });
    detail.value = res?.result?.result ?? res?.result ?? res;
    const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
    if (props.payload?.vendor_id || tab?.payload?.vendor_id) {
      clearPendingVendorProfileView();
    }
  } catch (e) {
    detail.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Tutup tab detail lalu aktifkan daftar asal. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const target = fromModuleId.value || LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(target);
}

/** Beri tahu daftar bahwa data penyedia berubah. */
function notifySaved(id, openDetail = false) {
  window.dispatchEvent(new CustomEvent('fw:vendor-saved', {
    detail: { vendor_id: id, open_detail: openDetail },
  }));
}

/** Jalankan aksi dengan spinner dan toast, lalu muat ulang profil. */
async function runAction(fn, okMsg) {
  busy.value = true;
  try {
    const res = await fn();
    toast.success(res?.message || okMsg);
    notifySaved(vendorId.value);
    return true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return false;
  } finally {
    busy.value = false;
  }
}

/** Ajukan verifikasi setelah konfirmasi. */
async function handleSubmit() {
  const nama = detail.value?.vendor?.vendor_nama || 'penyedia';
  const ok = await confirm(
    'Ajukan verifikasi?',
    `Data "${nama}" akan dikirim untuk diverifikasi dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  await runAction(() => api('vendor', 'submit', { vendor_id: vendorId.value }), 'Penyedia diajukan.');
}

/** Hapus draf lalu kembali ke daftar. */
async function handleDelete() {
  const nama = detail.value?.vendor?.vendor_nama || 'penyedia';
  const ok = await confirmDelete('Hapus penyedia?', `Penyedia "${nama}" akan dihapus.`);
  if (!ok) return;
  busy.value = true;
  try {
    const res = await api('vendor', 'delete', { vendor_id: vendorId.value });
    toast.success(res.message || 'Penyedia dihapus.');
    window.dispatchEvent(new CustomEvent('fw:vendor-saved', {
      detail: { vendor_id: vendorId.value, removed: true },
    }));
    await goBack();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Verifikasi sederhana: setujui langsung. */
async function handleVerifyApprove() {
  const nama = detail.value?.vendor?.vendor_nama || 'penyedia';
  const ok = await confirm('Verifikasi penyedia?', `"${nama}" akan diverifikasi dan berstatus Aktif.`, 'Ya, verifikasi');
  if (!ok) return;
  await runAction(
    () => api('vendor', 'verify', { vendor_id: vendorId.value, decision: 'approved' }),
    'Penyedia berhasil diverifikasi.',
  );
}

/** Buka dialog tolak. */
function openReject() {
  rejectForm.alasan = '';
  showReject.value = true;
}

/** Kirim penolakan verifikasi sederhana. */
async function submitReject() {
  if (rejectForm.alasan.trim() === '') {
    toast.warning('Alasan penolakan wajib diisi.');
    return;
  }
  const ok = await runAction(
    () => api('vendor', 'verify', {
      vendor_id: vendorId.value,
      decision: 'rejected',
      vendor_verifikasi_alasan: rejectForm.alasan,
    }),
    'Penyedia ditolak.',
  );
  if (ok) showReject.value = false;
}

/** Buka panel tinjauan kelengkapan. */
function openCompliance() {
  openVendorComplianceEdit(detail.value?.vendor ?? { vendor_id: vendorId.value });
}

/** Buka modul daftar hitam dengan penyedia ini. */
function openBlacklist() {
  if (!vendorId.value) return;
  openVendorBlacklist({
    vendor_id: vendorId.value,
    vendor_nama: detail.value?.vendor?.vendor_nama ?? '',
    open_form: true,
  });
}

/** Buka dialog penilaian kinerja. */
function openSkor() {
  Object.assign(skorForm, { predikat: 'Baik', kualitas: 80, ketepatan: 80, pelayanan: 80 });
  showSkor.value = true;
}

/** Kirim penilaian kinerja. */
async function submitSkor() {
  const ok = await runAction(
    () => api('vendor_skor', 'submit', {
      vendor_id: vendorId.value,
      vendor_skor_predikat: skorForm.predikat,
      vendor_skor_indikator: {
        kualitas: skorForm.kualitas,
        ketepatan: skorForm.ketepatan,
        pelayanan: skorForm.pelayanan,
      },
    }),
    'Penilaian tersimpan.',
  );
  if (ok) showSkor.value = false;
}

/** Buka dialog tiket helpdesk. */
function openTiket() {
  tiketForm.judul = '';
  tiketForm.deskripsi = '';
  showTiket.value = true;
}

/** Kirim tiket baru. */
async function submitTiket() {
  const ok = await runAction(
    () => api('vendor_tiket', 'create', {
      vendor_id: vendorId.value,
      vendor_tiket_judul: tiketForm.judul,
      vendor_tiket_deskripsi: tiketForm.deskripsi,
    }),
    'Tiket dibuat.',
  );
  if (ok) showTiket.value = false;
}

/** Ubah status tiket. */
async function resolveTiket(row, status) {
  await runAction(
    () => api('vendor_tiket', 'resolve', { vendor_tiket_id: row.vendor_tiket_id, vendor_tiket_status: status }),
    'Tiket diperbarui.',
  );
}

/** Muat ulang bila form atau daftar mengubah penyedia yang sama. */
function onVendorSaved(ev) {
  if (ev?.detail?.removed) return;
  const id = String(ev?.detail?.vendor_id ?? '');
  if (id && id === vendorId.value) void loadProfile();
}

/** Muat ulang setelah sanksi dicatat atau dicabut. */
function onBlacklistSaved(ev) {
  const id = String(ev?.detail?.vendor_id ?? '');
  if (id && id === vendorId.value) void loadProfile();
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(
  () => [props.payload?.vendor_id, vendorId.value],
  () => {
    void loadProfile();
  },
);

onMounted(() => {
  void loadProfile();
  window.addEventListener('fw:vendor-saved', onVendorSaved);
  window.addEventListener('fw:vendor-blacklist-saved', onBlacklistSaved);
});

onUnmounted(() => {
  window.removeEventListener('fw:vendor-saved', onVendorSaved);
  window.removeEventListener('fw:vendor-blacklist-saved', onBlacklistSaved);
});
</script>

<template>
  <div class="module-vendor-profile-view">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !detail" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="showNotFound" class="rv-notfound">
        <i class="pi pi-building" aria-hidden="true"></i>
        <p>
          Belum ada penyedia yang dipilih. Buka dari
          <a href="#" class="rv-notfound-link" @click.prevent="goBack">daftar Manajemen Vendor</a>.
        </p>
      </div>
      <div v-else-if="pageError && !detail" class="rv-notfound">
        <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="goBack" />
      </div>

      <VendorProfileBody
        v-else-if="detail"
        :module-id="MODULE_ID"
        :page-title="moduleTitle"
        :page-subtitle="moduleSubtitle"
        :row="detail"
        :busy="busy"
        :can-back="canBack"
        @back="goBack"
        @edit="openVendorEdit(detail.vendor)"
        @submit="handleSubmit"
        @delete="handleDelete"
        @verify-approve="handleVerifyApprove"
        @verify-reject="openReject"
        @compliance="openCompliance"
        @blacklist="openBlacklist"
        @skor="openSkor"
        @tiket="openTiket"
        @resolve-tiket="resolveTiket"
      />
    </div>

    <AppModalDialog v-model:visible="showReject" variant="danger" icon="pi pi-times-circle" title="Tolak penyedia" :subtitle="detail?.vendor?.vendor_nama" size="md">
      <div class="vd-form">
        <label for="vpv-reject-alasan">Alasan penolakan <span class="pld-req">*</span></label>
        <Textarea id="vpv-reject-alasan" v-model="rejectForm.alasan" rows="3" class="w-full" />
        <small class="vd-hint">Penyedia dapat memperbaiki data lalu mengajukan ulang.</small>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showReject = false" />
        <Button label="Tolak" severity="danger" :loading="busy" @click="submitReject" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showSkor" variant="primary" icon="pi pi-star" title="Nilai kinerja" subtitle="Skor 0–100 per indikator" size="md">
      <div class="vd-form">
        <label for="vpv-predikat">Predikat</label>
        <InputText id="vpv-predikat" v-model="skorForm.predikat" class="w-full" />
        <label for="vpv-kualitas">Kualitas</label>
        <InputNumber id="vpv-kualitas" v-model="skorForm.kualitas" :min="0" :max="100" class="w-full" />
        <label for="vpv-ketepatan">Ketepatan waktu</label>
        <InputNumber id="vpv-ketepatan" v-model="skorForm.ketepatan" :min="0" :max="100" class="w-full" />
        <label for="vpv-pelayanan">Pelayanan</label>
        <InputNumber id="vpv-pelayanan" v-model="skorForm.pelayanan" :min="0" :max="100" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSkor = false" />
        <Button label="Simpan penilaian" :loading="busy" @click="submitSkor" />
      </template>
    </AppModalDialog>

    <AppModalDialog v-model:visible="showTiket" variant="info" icon="pi pi-ticket" title="Tiket helpdesk" subtitle="Sampaikan kendala atau pertanyaan" size="md">
      <div class="vd-form">
        <label for="vpv-tk-judul">Judul</label>
        <InputText id="vpv-tk-judul" v-model="tiketForm.judul" class="w-full" />
        <label for="vpv-tk-desk">Deskripsi</label>
        <Textarea id="vpv-tk-desk" v-model="tiketForm.deskripsi" rows="4" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showTiket = false" />
        <Button label="Kirim tiket" :loading="busy" @click="submitTiket" />
      </template>
    </AppModalDialog>
  </div>
</template>
