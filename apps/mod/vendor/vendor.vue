<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useVendorEdit } from '@/composables/useVendorEdit';
import { useAuthStore } from '@/stores/auth';
import VendorDetailView from './components/VendorDetailView.vue';
import VendorListView from './components/VendorListView.vue';
import './vendor.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + pembuka tab form entry
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const { openVendorCreate, openVendorEdit } = useVendorEdit(MODULE_ID);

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
/** Layar aktif: list | detail. */
const currentView = ref('list');
/** Bundel vendor_get aktif. */
const detail = ref(null);
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat detail. */
const bootLoading = ref(false);
/** Ref list agar bisa reload tanpa remount. */
const listRef = ref(null);
/** Sedang menjalankan aksi. */
const saving = ref(false);
/** Akun internal punya daftar; akun vendor langsung ke detail data sendiri. */
const canList = computed(() => can('vendor_list'));
/** Vendor milik akun (group vendor) dari data_list. */
const ownVendorId = ref(null);

/** Dialog aksi detail + blast. */
const showVerify = ref(false);
const showBlacklist = ref(false);
const showSkor = ref(false);
const showTiket = ref(false);
const showBlast = ref(false);

/** Form dialog. */
const verifyForm = reactive({ decision: 'approved', alasan: '' });
const blacklistForm = reactive({ alasan: '', mulai: '', selesai: '' });
const skorForm = reactive({ predikat: 'Baik', kualitas: 80, ketepatan: 80, pelayanan: 80 });
const tiketForm = reactive({ judul: '', deskripsi: '' });
const blastForm = reactive({ judul: '', pesan: '' });

/** Opsi keputusan verifikasi. */
const decisionOptions = [
  { label: 'Setujui (aktif)', value: 'approved' },
  { label: 'Tolak', value: 'rejected' },
];

/** Vendor aktif dari detail. */
const currentVendorId = computed(() => detail.value?.vendor?.vendor_id ?? null);

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail vendor (termasuk anak-anak tab). */
async function loadDetail(id) {
  const res = await module(MODULE_ID, 'vendor', 'get', { vendor_id: id });
  detail.value = res?.result?.result ?? res?.result ?? res;
}

/** Tampilkan list; muat ulang bila diminta. */
async function goList(opts = {}) {
  currentView.value = 'list';
  detail.value = null;
  pageError.value = '';
  if (opts.refresh) await listRef.value?.reload?.();
}

/** Buka detail satu vendor. */
async function goDetail(row) {
  bootLoading.value = true;
  pageError.value = '';
  try {
    await loadDetail(row.vendor_id);
    currentView.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    bootLoading.value = false;
  }
}

// ============================================================
// AKSI
// ============================================================
/** Muat ulang bundel detail yang sedang dibuka (setelah aksi). */
async function refreshDetail() {
  if (currentVendorId.value) await loadDetail(currentVendorId.value);
}

/** Jalankan aksi dengan spinner, toast hasil, lalu muat ulang detail. */
async function runAction(fn, okMsg) {
  saving.value = true;
  try {
    const res = await fn();
    toast.success(res?.message || okMsg);
    await refreshDetail();
    return true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
    return false;
  } finally {
    saving.value = false;
  }
}

/** Ajukan verifikasi setelah konfirmasi (dari daftar atau detail). */
async function handleSubmit(row) {
  const ok = await confirm(
    'Ajukan verifikasi?',
    `Data "${row.vendor_nama}" akan dikirim untuk diverifikasi dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'submit', { vendor_id: row.vendor_id });
    toast.success(res.message || 'Penyedia diajukan.');
    if (currentView.value === 'detail') await refreshDetail();
    else await listRef.value?.reload?.();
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
    const res = await module(MODULE_ID, 'vendor', 'delete', { vendor_id: row.vendor_id });
    toast.success(res.message || 'Penyedia dihapus.');
    await goList({ refresh: true });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka dialog verifikasi. */
function openVerify() {
  verifyForm.decision = 'approved';
  verifyForm.alasan = '';
  showVerify.value = true;
}

/** Kirim keputusan verifikasi. */
async function submitVerify() {
  const ok = await runAction(
    () =>
      module(MODULE_ID, 'vendor', 'verify', {
        vendor_id: currentVendorId.value,
        decision: verifyForm.decision,
        vendor_verifikasi_alasan: verifyForm.alasan,
      }),
    'Keputusan verifikasi tersimpan.',
  );
  if (ok) showVerify.value = false;
}

/** Buka dialog blacklist. */
function openBlacklist() {
  blacklistForm.alasan = '';
  blacklistForm.mulai = new Date().toISOString().slice(0, 10);
  blacklistForm.selesai = '';
  showBlacklist.value = true;
}

/** Kirim blacklist. */
async function submitBlacklist() {
  const ok = await runAction(
    () =>
      module(MODULE_ID, 'vendor', 'blacklist', {
        vendor_id: currentVendorId.value,
        vendor_blacklist_alasan: blacklistForm.alasan,
        vendor_blacklist_mulai: blacklistForm.mulai || undefined,
        vendor_blacklist_selesai: blacklistForm.selesai || undefined,
      }),
    'Penyedia di-blacklist.',
  );
  if (ok) showBlacklist.value = false;
}

/** Buka dialog penilaian kinerja. */
function openSkor() {
  Object.assign(skorForm, { predikat: 'Baik', kualitas: 80, ketepatan: 80, pelayanan: 80 });
  showSkor.value = true;
}

/** Kirim penilaian kinerja. */
async function submitSkor() {
  const ok = await runAction(
    () =>
      module(MODULE_ID, 'vendor_skor', 'submit', {
        vendor_id: currentVendorId.value,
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
    () =>
      module(MODULE_ID, 'vendor_tiket', 'create', {
        vendor_id: currentVendorId.value,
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
    () => module(MODULE_ID, 'vendor_tiket', 'resolve', { vendor_tiket_id: row.vendor_tiket_id, vendor_tiket_status: status }),
    'Tiket diperbarui.',
  );
}

/** Kirim pemberitahuan massal ke penyedia aktif. */
async function sendBlast() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor_blast', 'send', {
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

/** Muat ulang setelah form entry menyimpan; buka detail bila diminta ("Simpan & Lanjutkan"). */
async function onVendorSaved(ev) {
  const id = ev?.detail?.vendor_id;
  if (ev?.detail?.open_detail && id) {
    await goDetail({ vendor_id: id });
    await listRef.value?.reload?.();
  } else if (currentView.value === 'detail' && id) {
    await loadDetail(id);
  } else {
    await listRef.value?.reload?.();
  }
}

/** Akun vendor (tanpa hak daftar): langsung buka data miliknya sendiri. */
async function bootOwn() {
  if (canList.value) return;
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    const meta = res?.result?.result ?? res?.result ?? {};
    ownVendorId.value = meta.own_vendor_id ?? null;
    if (ownVendorId.value) await goDetail({ vendor_id: ownVendorId.value });
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
  void bootOwn();
  window.addEventListener('fw:vendor-saved', onVendorSaved);
});

onUnmounted(() => window.removeEventListener('fw:vendor-saved', onVendorSaved));
</script>

<template>
  <div class="module-vendor">
    <AppPageAlert v-if="pageError" class="mb-2">{{ pageError }}</AppPageAlert>
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <VendorListView
      v-if="canList"
      v-show="currentView === 'list'"
      ref="listRef"
      :module-id="MODULE_ID"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      @add="openVendorCreate()"
      @view="goDetail"
      @edit="openVendorEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @blast="showBlast = true"
      @error="(msg) => (pageError = msg)"
    />
    <VendorDetailView
      v-if="currentView === 'detail' && detail && !bootLoading"
      :module-id="MODULE_ID"
      :breadcrumb-group="breadcrumbGroup"
      :breadcrumb-current="breadcrumbCurrent"
      :row="detail"
      :busy="saving"
      :can-back="canList"
      @back="goList({ refresh: true })"
      @edit="openVendorEdit(detail.vendor)"
      @submit="handleSubmit(detail.vendor)"
      @delete="handleDelete(detail.vendor)"
      @verify="openVerify"
      @blacklist="openBlacklist"
      @skor="openSkor"
      @tiket="openTiket"
      @resolve-tiket="resolveTiket"
    />

    <!-- ── Dialog verifikasi ── -->
    <AppModalDialog v-model:visible="showVerify" variant="primary" icon="pi pi-verified" title="Verifikasi penyedia" subtitle="Setujui atau tolak data penyedia" size="md">
      <div class="vd-form">
        <label for="vd-decision">Keputusan</label>
        <Select id="vd-decision" v-model="verifyForm.decision" :options="decisionOptions" option-label="label" option-value="value" class="w-full" />
        <label for="vd-alasan">Alasan {{ verifyForm.decision === 'rejected' ? '(wajib)' : '(opsional)' }}</label>
        <Textarea id="vd-alasan" v-model="verifyForm.alasan" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showVerify = false" />
        <Button label="Simpan keputusan" :loading="saving" @click="submitVerify" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog blacklist ── -->
    <AppModalDialog v-model:visible="showBlacklist" variant="danger" icon="pi pi-ban" title="Blacklist penyedia" subtitle="Penyedia tidak dapat mengikuti pengadaan" size="md">
      <div class="vd-form">
        <label for="vd-bl-alasan">Alasan</label>
        <Textarea id="vd-bl-alasan" v-model="blacklistForm.alasan" rows="3" class="w-full" />
        <label for="vd-bl-mulai">Mulai (YYYY-MM-DD)</label>
        <InputText id="vd-bl-mulai" v-model="blacklistForm.mulai" class="w-full" />
        <label for="vd-bl-selesai">Selesai (opsional)</label>
        <InputText id="vd-bl-selesai" v-model="blacklistForm.selesai" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBlacklist = false" />
        <Button label="Blacklist" severity="danger" :loading="saving" @click="submitBlacklist" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog kinerja ── -->
    <AppModalDialog v-model:visible="showSkor" variant="primary" icon="pi pi-star" title="Nilai kinerja" subtitle="Skor 0–100 per indikator" size="md">
      <div class="vd-form">
        <label for="vd-predikat">Predikat</label>
        <InputText id="vd-predikat" v-model="skorForm.predikat" class="w-full" />
        <label for="vd-kualitas">Kualitas</label>
        <InputNumber id="vd-kualitas" v-model="skorForm.kualitas" :min="0" :max="100" class="w-full" />
        <label for="vd-ketepatan">Ketepatan waktu</label>
        <InputNumber id="vd-ketepatan" v-model="skorForm.ketepatan" :min="0" :max="100" class="w-full" />
        <label for="vd-pelayanan">Pelayanan</label>
        <InputNumber id="vd-pelayanan" v-model="skorForm.pelayanan" :min="0" :max="100" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSkor = false" />
        <Button label="Simpan penilaian" :loading="saving" @click="submitSkor" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog tiket ── -->
    <AppModalDialog v-model:visible="showTiket" variant="info" icon="pi pi-ticket" title="Tiket helpdesk" subtitle="Sampaikan kendala atau pertanyaan" size="md">
      <div class="vd-form">
        <label for="vd-tk-judul">Judul</label>
        <InputText id="vd-tk-judul" v-model="tiketForm.judul" class="w-full" />
        <label for="vd-tk-desk">Deskripsi</label>
        <Textarea id="vd-tk-desk" v-model="tiketForm.deskripsi" rows="4" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showTiket = false" />
        <Button label="Kirim tiket" :loading="saving" @click="submitTiket" />
      </template>
    </AppModalDialog>

    <!-- ── Dialog pemberitahuan massal ── -->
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
