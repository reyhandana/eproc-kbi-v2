<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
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
import { useVendorBlacklist } from '@/composables/useVendorBlacklist';
import { useVendorEdit } from '@/composables/useVendorEdit';
import { useVendorUsulanEdit } from '@/composables/useVendorUsulanEdit';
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
/** Akun internal punya daftar; akun vendor langsung ke detail data sendiri. */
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
/** Daftar hitam (jenis, bukti, cabut) dibuka sebagai modul sendiri. */
const { openVendorBlacklist } = useVendorBlacklist(MODULE_ID);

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
/** Vendor milik akun (group vendor) dari data_list. */
const ownVendorId = ref(null);
/** Muat opsi jabatan selesai (sukses atau gagal). */
const jabatanBootDone = ref(false);

/** Dialog aksi detail + blast. */
const showReject = ref(false);
const showCompliance = ref(false);
const showSkor = ref(false);
const showTiket = ref(false);
const showBlast = ref(false);

/** Form dialog. */
/** Penyedia yang sedang diverifikasi (dari daftar atau detail). */
const verifyRow = ref(null);
const rejectForm = reactive({ alasan: '' });
const complianceForm = reactive({ decision: 'approved', alasan: '', checks: {} });
const skorForm = reactive({ predikat: 'Baik', kualitas: 80, ketepatan: 80, pelayanan: 80 });
const tiketForm = reactive({ judul: '', deskripsi: '' });
const blastForm = reactive({ judul: '', pesan: '' });

/** Butir pemeriksaan kepatuhan (selaras COMPLIANCE_CHECKS di server). */
const COMPLIANCE_CHECKS = [
  { key: 'dokumen_lengkap', label: 'Dokumen legalitas lengkap dan masih berlaku' },
  { key: 'npwp_nib_sesuai', label: 'NPWP dan NIB sesuai dengan data penyedia' },
  { key: 'bebas_blacklist', label: 'Tidak terdaftar dalam daftar hitam' },
  { key: 'pengurus_valid', label: 'Data pengurus dan alamat dapat dipertanggungjawabkan' },
];

/** Opsi keputusan review kepatuhan. */
const complianceDecisionOptions = [
  { label: 'Setujui (terverifikasi)', value: 'approved' },
  { label: 'Tolak', value: 'rejected' },
];

/** Semua butir kepatuhan tercentang. */
const allChecked = computed(() => COMPLIANCE_CHECKS.every((c) => complianceForm.checks[c.key] === true));

/** Vendor aktif dari detail. */
const currentVendorId = computed(() => detail.value?.vendor?.vendor_id ?? null);

// ============================================================
// NAVIGASI
// ============================================================
/** Muat detail vendor (termasuk anak-anak tab). */
async function loadDetail(id) {
  const res = await api('vendor', 'get', { vendor_id: id });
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

/** Jalankan aksi dengan spinner, toast hasil, lalu muat ulang layar aktif. */
async function runAction(fn, okMsg) {
  saving.value = true;
  try {
    const res = await fn();
    toast.success(res?.message || okMsg);
    // Aksi dari daftar memuat ulang daftar; dari detail memuat ulang detail.
    if (currentView.value === 'detail') await refreshDetail();
    else await listRef.value?.reload?.();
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
    const res = await api('vendor', 'submit', { vendor_id: row.vendor_id });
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
    const res = await api('vendor', 'delete', { vendor_id: row.vendor_id });
    toast.success(res.message || 'Penyedia dihapus.');
    await goList({ refresh: true });
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Verifikasi sederhana (DRT): setujui langsung setelah konfirmasi. */
async function handleVerifyApprove(row) {
  const ok = await confirm('Verifikasi penyedia?', `"${row.vendor_nama}" akan diverifikasi dan berstatus Aktif.`, 'Ya, verifikasi');
  if (!ok) return;
  const done = await runAction(
    () => api('vendor', 'verify', { vendor_id: row.vendor_id, decision: 'approved' }),
    'Penyedia berhasil diverifikasi.',
  );
  return done;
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
  const ok = await runAction(
    () => api('vendor', 'verify', { vendor_id: verifyRow.value.vendor_id, decision: 'rejected', vendor_verifikasi_alasan: rejectForm.alasan }),
    'Penyedia ditolak.',
  );
  if (ok) showReject.value = false;
}

/** Buka dialog verifikasi kepatuhan. */
function openCompliance(row) {
  verifyRow.value = row;
  complianceForm.decision = 'approved';
  complianceForm.alasan = '';
  complianceForm.checks = {};
  showCompliance.value = true;
}

/** Kirim keputusan review kepatuhan. */
async function submitCompliance() {
  if (complianceForm.decision === 'approved' && !allChecked.value) {
    toast.warning('Centang semua butir pemeriksaan untuk menyetujui.');
    return;
  }
  if (complianceForm.decision === 'rejected' && complianceForm.alasan.trim() === '') {
    toast.warning('Alasan penolakan wajib diisi.');
    return;
  }
  const ok = await runAction(
    () =>
      api('vendor', 'compliance_verify', {
        vendor_id: verifyRow.value.vendor_id,
        decision: complianceForm.decision,
        checklist: { ...complianceForm.checks },
        alasan: complianceForm.alasan,
      }),
    complianceForm.decision === 'approved' ? 'Penyedia terverifikasi.' : 'Verifikasi kepatuhan ditolak.',
  );
  if (ok) showCompliance.value = false;
}

/** Buka modul daftar hitam dengan penyedia ini sudah terpilih. */
function openBlacklist() {
  const id = currentVendorId.value;
  if (!id) return;
  openVendorBlacklist({
    vendor_id: id,
    vendor_nama: detail.value?.vendor?.vendor_nama ?? '',
    open_form: true,
  });
}

/** Muat ulang daftar/detail setelah sanksi dicatat atau dicabut. */
function onBlacklistSaved(ev) {
  const id = ev?.detail?.vendor_id;
  if (currentView.value === 'detail' && id && id === currentVendorId.value) {
    void loadDetail(id);
  }
  void listRef.value?.reload?.();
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
      api('vendor_skor', 'submit', {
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
      api('vendor_tiket', 'create', {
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
    () => api('vendor_tiket', 'resolve', { vendor_tiket_id: row.vendor_tiket_id, vendor_tiket_status: status }),
    'Tiket diperbarui.',
  );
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
    const res = await api('data', 'list', {});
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
/** Ganti jabatan → muat ulang daftar. */
function onJabatanChange(id) {
  setActiveUserJabatanId(id);
  void listRef.value?.reload?.();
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
    <div v-if="bootLoading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

    <VendorListView
      v-if="canList && jabatanBootDone && (workContextReady || needsJabatanPicker)"
      v-show="currentView === 'list'"
      :fetch-enabled="workContextReady"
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
      @add="openUsulanCreate({ title: 'Usulan Vendor', user_jabatan_id: activeUserJabatanId })"
      @jabatan-change="onJabatanChange"
      @view="goDetail"
      @edit="openVendorEdit"
      @submit="handleSubmit"
      @delete="handleDelete"
      @verify-approve="handleVerifyApprove"
      @verify-reject="openReject"
      @compliance="openCompliance"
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
      @verify-approve="handleVerifyApprove(detail.vendor)"
      @verify-reject="openReject(detail.vendor)"
      @compliance="openCompliance(detail.vendor)"
      @blacklist="openBlacklist"
      @skor="openSkor"
      @tiket="openTiket"
      @resolve-tiket="resolveTiket"
    />

    <!-- ── Dialog tolak verifikasi (DRT sederhana) ── -->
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

    <!-- ── Dialog verifikasi kepatuhan ── -->
    <AppModalDialog v-model:visible="showCompliance" variant="primary" icon="pi pi-shield" title="Verifikasi kepatuhan" :subtitle="verifyRow?.vendor_nama" size="md">
      <div class="vd-form">
        <label>Butir pemeriksaan</label>
        <div v-for="c in COMPLIANCE_CHECKS" :key="c.key" class="vd-check">
          <Checkbox v-model="complianceForm.checks[c.key]" binary :input-id="`vd-chk-${c.key}`" :disabled="complianceForm.decision === 'rejected'" />
          <label :for="`vd-chk-${c.key}`">{{ c.label }}</label>
        </div>
        <label for="vd-comp-decision">Keputusan</label>
        <Select id="vd-comp-decision" v-model="complianceForm.decision" :options="complianceDecisionOptions" option-label="label" option-value="value" class="w-full" />
        <label for="vd-comp-alasan">Catatan {{ complianceForm.decision === 'rejected' ? '(wajib)' : '(opsional)' }}</label>
        <Textarea id="vd-comp-alasan" v-model="complianceForm.alasan" rows="3" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showCompliance = false" />
        <Button label="Simpan keputusan" :loading="saving" :disabled="complianceForm.decision === 'approved' && !allChecked" @click="submitCompliance" />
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
