<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import { durationDays, relativeDays } from '../_shared/eprocDetailRules.ts';
import { canActivateContractStatus, canUpdateContractMetaStatus, mapLegacyContractStatus } from '../_shared/eprocContractHelpers.ts';
import {
  ACTIVITY_KIND_LABEL,
  DOCUMENT_TYPE_LABEL,
  PAYMENT_METHOD_LABEL,
  PROGRESS_METHOD_LABEL,
  STATUS_ICON,
  STATUS_TONE,
  TYPE_LABEL,
  amendmentStatusLabel,
  documentTypeLabel,
  paymentMethodLabel,
  progressMethodLabel,
  statusLabel,
  typeLabel,
} from './components/contractStatus.js';
import './contract-view.css';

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
const MODULE_ID = 'contract-view';
/** Modul daftar tujuan tombol kembali. */
const LIST_MODULE_ID = 'contract';

/** Dispatcher API + RBAC + toast + konfirmasi + formatter + tab. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** PK kontrak dari payload tab. */
const contractId = computed(() => String(props.payload?.contract_id ?? '').trim() || null);
/** Sedang memuat bundel detail. */
const loading = ref(false);
/** Sedang menyimpan atau mengubah status. */
const busy = ref(false);
/** Error muat halaman. */
const pageError = ref('');
/** Bundel contract_get (KPI, penutupan, aktivitas). */
const detail = ref(null);
/** Aktor penyedia — dokumen final tidak boleh ditandai. */
const vendorScope = ref(false);
/** Tab yang sedang terbuka. */
const tab = ref('ringkasan');
/** Menu Proses Lanjutan. */
const menuRef = ref(null);
/** Daftar dokumen dari document_list. */
const dokumen = ref([]);
/** Dokumen yang sedang dipratinjau. */
const selectedDocId = ref('');
/** Daftar addendum. */
const addendum = ref([]);
/** Filter jenis pada tab riwayat. */
const activityKind = ref('semua');
/** Dialog ubah meta. */
const showMeta = ref(false);
/** Dialog meta dokumen. */
const showDoc = ref(false);
/** Dialog ajukan addendum. */
const showAmd = ref(false);
/** Galat di dalam dialog meta. */
const metaError = ref('');
/** Galat simpan dokumen. */
const docError = ref('');
/** Galat simpan addendum. */
const amdError = ref('');
/** Pilihan unit untuk dialog meta. */
const unitOptions = ref([]);
/** Isian dialog meta. */
const form = reactive({
  contract_id: '',
  contract_title: '',
  contract_type: '',
  owner_unit_id: '',
  progress_method: '',
  payment_method: '',
  contract_mulai: null,
  contract_selesai: null,
  contract_garansi_mulai: null,
  contract_garansi_selesai: null,
  contract_mata_uang: '',
  contract_pajak_catatan: '',
  unit_nama: '',
});
/** Isian meta dokumen (tautan, jenis, versi). */
const docForm = reactive({
  contract_id: '',
  contract_document_id: '',
  contract_document_tipe: '',
  contract_document_nama: '',
  contract_document_url: '',
  contract_document_versi: null,
  contract_document_final: false,
});
/** Isian ajuan addendum. Delta 0 berarti hanya mengubah tanggal. */
const amdForm = reactive({
  alasan: '',
  efektif: null,
  delta: null,
  url: '',
  selesai: null,
});

/** Opsi jenis / metode (nilai kanonik). */
const typeOptions = Object.entries(TYPE_LABEL).map(([value, label]) => ({ value, label }));
const progressOptions = Object.entries(PROGRESS_METHOD_LABEL).map(([value, label]) => ({ value, label }));
const paymentOptions = Object.entries(PAYMENT_METHOD_LABEL).map(([value, label]) => ({ value, label }));
/** Pilihan jenis dokumen. */
const documentTypeOptions = Object.entries(DOCUMENT_TYPE_LABEL).map(([value, label]) => ({ value, label }));
/** Pilihan filter riwayat. */
const activityKindOptions = Object.entries(ACTIVITY_KIND_LABEL).map(([value, label]) => ({ value, label }));

/** Tab sibling: kelola di modul sendiri, profil tetap pusatnya. */
const siblingTabs = [
  { value: 'progress', label: 'Progres', icon: 'pi pi-chart-line', moduleId: 'contract-progress', ready: true },
  { value: 'payment', label: 'Termin & Pembayaran', icon: 'pi pi-wallet', moduleId: 'contract-payment', ready: true },
  { value: 'bast', label: 'Pemeriksaan & BAST', icon: 'pi pi-clipboard', moduleId: 'contract-bast', ready: true },
  { value: 'warranty', label: 'Garansi', icon: 'pi pi-shield', moduleId: 'contract-warranty', ready: true },
  { value: 'eval', label: 'Evaluasi', icon: 'pi pi-star', moduleId: 'contract-vendor-eval', ready: true },
];

// ============================================================
// COMPUTED
// ============================================================
/** Status kanonik untuk label dan tombol. */
const status = computed(() => {
  try {
    return mapLegacyContractStatus(detail.value?.contract_status);
  } catch {
    return String(detail.value?.contract_status ?? '');
  }
});
/** Tampilkan keadaan kosong bila tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !contractId.value);
/** Ubah meta hanya bila status dan hak mengizinkan. */
const showEdit = computed(() => can('contract_update_meta') && canUpdateContractMetaStatus(status.value));
/** Menu lanjutan: aktifkan bila status masih draf / menunggu. */
const menuItems = computed(() => {
  const items = [];
  if (can('contract_activate') && canActivateContractStatus(status.value)) {
    items.push({ label: 'Aktifkan kontrak', icon: 'pi pi-check', command: () => void handleActivate() });
  }
  return items;
});
/** KPI ringkas dari payload. */
const kpi = computed(() => detail.value?.kpi ?? {});
/** Nilai berjalan setelah addendum yang disetujui. */
const nilaiBerjalan = computed(() => detail.value?.current_value ?? detail.value?.contract_nilai);
/** Nilai awal tetap baseline. */
const nilaiAwal = computed(() => detail.value?.initial_value ?? detail.value?.contract_nilai);
/** Persen progres terverifikasi. */
const progres = computed(() => Number(kpi.value.progress_verified ?? 0));
/** Durasi dan teks relatif periode. */
const durasi = computed(() => durationDays(detail.value?.contract_mulai, detail.value?.contract_selesai));
const mulaiRelatif = computed(() => relativeDays(detail.value?.contract_mulai));
const selesaiRelatif = computed(() => relativeDays(detail.value?.contract_selesai));
/** Tahun dari tanggal mulai. */
const tahun = computed(() => {
  const raw = String(detail.value?.contract_mulai ?? '').slice(0, 4);
  return /^\d{4}$/.test(raw) ? raw : '—';
});
/** Ringkasan penutupan pengadaan (baca saja). */
const penutupan = computed(() => detail.value?.penutupan ?? {});
/** Riwayat setelah filter jenis. */
const aktivitasTampil = computed(() => {
  const rows = detail.value?.aktivitas ?? [];
  if (activityKind.value === 'semua') return rows;
  return rows.filter((item) => item.jenis === activityKind.value);
});
/** Dokumen yang panel kanannya ditampilkan. */
const selectedDoc = computed(() => {
  const rows = dokumen.value;
  const hit = rows.find((doc) => String(doc.contract_document_id) === selectedDocId.value);
  return hit || rows[0] || null;
});
/** Boleh mencatat meta dokumen. */
const canUploadDoc = computed(() => can('document_upsert'));
/** Ajukan hanya pada kontrak berjalan dan bila berhak. */
const canSubmitAmd = computed(() => can('amendment_submit') && (status.value === 'active' || status.value === 'suspended'));
/** Putuskan addendum yang masih menunggu. */
const canApproveAmd = computed(() => can('amendment_approve'));
/** Unit dialog: daftar master plus unit yang sedang terpasang. */
const unitSelect = computed(() => {
  const opts = unitOptions.value.slice();
  if (form.owner_unit_id && !opts.some((opt) => opt.value === form.owner_unit_id)) {
    opts.unshift({ label: form.unit_nama || 'Unit saat ini', value: form.owner_unit_id });
  }
  return opts;
});
/** Pratinjau nilai berjalan bila addendum ini disetujui. */
const previewNilai = computed(() => {
  const base = Number(nilaiBerjalan.value ?? 0);
  const delta = Number(amdForm.delta ?? 0);
  if (!Number.isFinite(base) || !Number.isFinite(delta)) return null;
  return base + delta;
});

// ============================================================
// HELPERS
// ============================================================
/** Payload list: array langsung atau bungkus lama. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Rupiah atau strip. */
function money(value) {
  return value == null || value === '' || Number.isNaN(Number(value)) ? '—' : formatRupiah(Number(value));
}

/** Tanggal tampilan atau strip. */
function tgl(value) {
  return value ? formatDate(value, 'DMY') : '—';
}

/** Waktu aktivitas. */
function waktu(value) {
  return value ? formatDate(value, 'HARI_DMY_JAM') : '';
}

/** Tanggal tersimpan menjadi Date lokal (tanpa geser zona). */
function parseIsoDate(value) {
  const text = String(value ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return null;
  const [year, month, day] = text.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** Date picker menjadi YYYY-MM-DD. */
function toIsoDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Beri tahu daftar agar memuat ulang setelah mutasi. */
function notifySaved(id) {
  window.dispatchEvent(new CustomEvent('fw:contract-saved', { detail: { contract_id: id } }));
}

/** Pilih dokumen pertama bila pilihan lama hilang. */
function syncDocSelection(rows) {
  const ids = rows.map((doc) => String(doc.contract_document_id ?? ''));
  if (!ids.includes(selectedDocId.value)) selectedDocId.value = ids[0] || '';
}

/** Isi dialog meta dari baris detail. */
function fillForm(row) {
  form.contract_id = String(row?.contract_id ?? '');
  form.contract_title = row?.contract_title ?? '';
  form.contract_type = row?.contract_type ?? '';
  form.owner_unit_id = row?.owner_unit_id ?? '';
  form.progress_method = row?.progress_method ?? '';
  form.payment_method = row?.payment_method ?? '';
  form.contract_mulai = parseIsoDate(row?.contract_mulai);
  form.contract_selesai = parseIsoDate(row?.contract_selesai);
  form.contract_garansi_mulai = parseIsoDate(row?.contract_garansi_mulai);
  form.contract_garansi_selesai = parseIsoDate(row?.contract_garansi_selesai);
  form.contract_mata_uang = row?.contract_mata_uang ?? '';
  form.contract_pajak_catatan = row?.contract_pajak_catatan ?? '';
  form.unit_nama = row?.unit_nama ?? '';
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Tutup tab profil lalu aktifkan daftar pelaksanaan. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(LIST_MODULE_ID);
}

/** Buka modul sibling dengan konteks kontrak ini. */
function openSibling(link) {
  if (!link.ready || !link.moduleId || !detail.value) return;
  const title = String(detail.value.contract_title || detail.value.contract_nomor || link.label);
  modulesStore.openModule(
    { module_id: link.moduleId, name: title, icon: link.icon },
    false,
    {
      contract_id: detail.value.contract_id,
      title,
      from_module_id: MODULE_ID,
    },
    true,
  );
}

// ============================================================
// MUAT DATA
// ============================================================
/** Muat pilihan unit untuk dialog meta. */
async function loadUnits() {
  if (!can('contract_unit_picklist') || unitOptions.value.length) return;
  try {
    const res = await module(MODULE_ID, 'contract', 'unit_picklist', {});
    unitOptions.value = unwrapList(res.result).map((row) => ({
      label: row.organisasi_nama,
      value: row.organisasi_id,
    }));
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat profil, dokumen, dan addendum untuk satu kontrak. */
async function loadProfile() {
  if (!contractId.value) {
    detail.value = null;
    dokumen.value = [];
    addendum.value = [];
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const boot = await module(MODULE_ID, 'data', 'list', {});
    vendorScope.value = Boolean(boot.result?.vendor_scope);
    const res = await module(MODULE_ID, 'contract', 'get', { contract_id: contractId.value });
    detail.value = res?.result ?? null;
    if (can('document_list')) {
      const listed = await module(MODULE_ID, 'document', 'list', { contract_id: contractId.value });
      dokumen.value = unwrapList(listed.result);
    } else {
      dokumen.value = detail.value?.dokumen ?? [];
    }
    syncDocSelection(dokumen.value);
    if (can('amendment_list')) {
      const listed = await module(MODULE_ID, 'amendment', 'list', { contract_id: contractId.value });
      addendum.value = unwrapList(listed.result);
    } else {
      addendum.value = [];
    }
  } catch (e) {
    detail.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat ulang bila daftar atau profil lain menyimpan kontrak yang sama. */
function onContractSaved(ev) {
  const id = String(ev?.detail?.contract_id ?? '');
  if (id && id === contractId.value) void loadProfile();
}

// ============================================================
// HANDLERS
// ============================================================
/** Buka dialog ubah meta. */
async function openMeta() {
  if (!detail.value) return;
  fillForm(detail.value);
  metaError.value = '';
  showMeta.value = true;
  await loadUnits();
}

/** Simpan meta lalu segarkan profil. */
async function saveMeta() {
  busy.value = true;
  metaError.value = '';
  try {
    const res = await module(MODULE_ID, 'contract', 'update_meta', {
      contract_id: form.contract_id,
      contract_title: form.contract_title || null,
      contract_type: form.contract_type || null,
      owner_unit_id: form.owner_unit_id || null,
      progress_method: form.progress_method || null,
      payment_method: form.payment_method || null,
      contract_mulai: toIsoDate(form.contract_mulai),
      contract_selesai: toIsoDate(form.contract_selesai),
      contract_garansi_mulai: toIsoDate(form.contract_garansi_mulai),
      contract_garansi_selesai: toIsoDate(form.contract_garansi_selesai),
      contract_mata_uang: form.contract_mata_uang || null,
      contract_pajak_catatan: form.contract_pajak_catatan || null,
    });
    toast.success(res.message || 'Data kontrak disimpan.');
    showMeta.value = false;
    notifySaved(form.contract_id);
    await loadProfile();
  } catch (e) {
    metaError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Aktifkan kontrak setelah konfirmasi. */
async function handleActivate() {
  if (!detail.value?.contract_id) return;
  const nama = detail.value.contract_title || detail.value.contract_nomor || 'kontrak ini';
  const ok = await confirm('Aktifkan kontrak?', `"${nama}" akan berstatus aktif.`, 'Ya, aktifkan');
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'contract', 'activate', { contract_id: detail.value.contract_id });
    toast.success(res.message || 'Kontrak diaktifkan.');
    notifySaved(detail.value.contract_id);
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Buka dialog dokumen baru. */
function openDocument() {
  docForm.contract_id = String(detail.value?.contract_id ?? '');
  docForm.contract_document_id = '';
  docForm.contract_document_tipe = '';
  docForm.contract_document_nama = '';
  docForm.contract_document_url = '';
  docForm.contract_document_versi = null;
  docForm.contract_document_final = false;
  docError.value = '';
  showDoc.value = true;
}

/** Buka dialog ubah dokumen yang belum final. */
function openDocumentEdit(doc) {
  if (doc?.contract_document_final) return;
  docForm.contract_id = String(detail.value?.contract_id ?? '');
  docForm.contract_document_id = String(doc?.contract_document_id ?? '');
  docForm.contract_document_tipe = doc?.contract_document_tipe ?? '';
  docForm.contract_document_nama = doc?.contract_document_nama ?? '';
  docForm.contract_document_url = doc?.contract_document_url ?? '';
  docForm.contract_document_versi = doc?.contract_document_versi == null ? null : Number(doc.contract_document_versi);
  docForm.contract_document_final = Boolean(doc?.contract_document_final);
  docError.value = '';
  showDoc.value = true;
}

/** Simpan meta dokumen lalu muat ulang daftar dan pratinjau. */
async function saveDocument() {
  if (!docForm.contract_document_tipe || !String(docForm.contract_document_url ?? '').trim()) {
    docError.value = 'Jenis dan tautan dokumen wajib diisi.';
    return;
  }
  busy.value = true;
  docError.value = '';
  try {
    const res = await module(MODULE_ID, 'document', 'upsert', {
      contract_id: docForm.contract_id,
      contract_document_id: docForm.contract_document_id || undefined,
      contract_document_tipe: docForm.contract_document_tipe,
      contract_document_nama: docForm.contract_document_nama || null,
      contract_document_url: String(docForm.contract_document_url).trim(),
      contract_document_versi: docForm.contract_document_versi,
      contract_document_final: vendorScope.value ? false : docForm.contract_document_final,
    });
    toast.success(res.message || 'Dokumen berhasil disimpan.');
    showDoc.value = false;
    if (docForm.contract_document_id) selectedDocId.value = docForm.contract_document_id;
    await loadProfile();
  } catch (e) {
    docError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Buka dialog ajuan addendum. */
function openAmendment() {
  amdForm.alasan = '';
  amdForm.efektif = null;
  amdForm.delta = null;
  amdForm.url = '';
  amdForm.selesai = null;
  amdError.value = '';
  showAmd.value = true;
}

/** Ajukan addendum. Nilai berjalan belum berubah sampai disetujui. */
async function saveAmendment() {
  if (!detail.value?.contract_id) return;
  if (!String(amdForm.alasan ?? '').trim() || !amdForm.efektif || amdForm.delta == null) {
    amdError.value = 'Alasan, tanggal efektif, dan perubahan nilai wajib diisi. Isi 0 bila hanya mengubah tanggal.';
    return;
  }
  busy.value = true;
  amdError.value = '';
  try {
    const res = await module(MODULE_ID, 'amendment', 'submit', {
      contract_id: detail.value.contract_id,
      reason: String(amdForm.alasan).trim(),
      effective_date: toIsoDate(amdForm.efektif),
      value_delta: amdForm.delta,
      document_url: String(amdForm.url ?? '').trim() || null,
      end_date: toIsoDate(amdForm.selesai),
    });
    toast.success(res.message || 'Addendum diajukan.');
    showAmd.value = false;
    notifySaved(detail.value.contract_id);
    await loadProfile();
  } catch (e) {
    amdError.value = formatUserFacingError(e);
  } finally {
    busy.value = false;
  }
}

/** Setujui atau tolak addendum yang menunggu. */
async function decideAmendment(item, keputusan) {
  if (!detail.value?.contract_id || !item?.contract_amendment_id) return;
  const setuju = keputusan === 'approve';
  const ok = await confirm(
    setuju ? 'Setujui addendum?' : 'Tolak addendum?',
    setuju
      ? 'Nilai berjalan akan berubah. Nilai awal serta riwayat pembayaran dan progres tetap tersimpan.'
      : 'Addendum ini tidak mengubah nilai kontrak.',
    setuju ? 'Ya, setujui' : 'Ya, tolak',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'amendment', 'approve', {
      contract_id: detail.value.contract_id,
      contract_amendment_id: item.contract_amendment_id,
      keputusan,
    });
    toast.success(res.message || (setuju ? 'Addendum disetujui.' : 'Addendum ditolak.'));
    notifySaved(detail.value.contract_id);
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(contractId, () => void loadProfile());

onMounted(() => {
  void loadProfile();
  window.addEventListener('fw:contract-saved', onContractSaved);
});

onUnmounted(() => window.removeEventListener('fw:contract-saved', onContractSaved));
</script>

<template>
  <div class="module-contract-view">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !detail" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="showNotFound" class="cv-notfound">
        <i class="pi pi-briefcase" aria-hidden="true"></i>
        <p>
          Belum ada kontrak yang dipilih. Buka dari
          <button type="button" class="cv-notfound-link" @click="goBack">daftar pelaksanaan kontrak</button>.
        </p>
      </div>

      <template v-else-if="detail">
        <nav class="pl-crumbs" aria-label="Breadcrumb">
          <button type="button" class="pl-crumb-link" @click="goBack">Pelaksanaan Kontrak</button>
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <strong>Detail kontrak</strong>
        </nav>

        <section class="cv-hero">
          <div class="cv-hero-main">
            <span class="cv-hero-icon"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
            <div class="min-w-0">
              <h1 class="cv-title">{{ detail.contract_title || detail.contract_nomor || 'Kontrak' }}</h1>
              <p v-if="detail.contract_nomor" class="cv-kode">{{ detail.contract_nomor }}</p>
              <p class="cv-sub">
                {{ detail.vendor_nama || 'Penyedia belum diisi' }}
                <span aria-hidden="true"> • </span>
                {{ detail.unit_nama || 'Unit belum diisi' }}
                <span aria-hidden="true"> • </span>
                Tahun {{ tahun }}
              </p>
              <span class="drc-status-tag" :class="`drc-status-tag--${STATUS_TONE[status] || 'inactive'}`">
                <i :class="STATUS_ICON[status] || 'pi pi-circle'" aria-hidden="true"></i>
                {{ statusLabel(status) }}
              </span>
            </div>
          </div>
          <div class="cv-hero-side">
            <div class="cv-actions">
              <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="goBack" />
              <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="openMeta" />
              <Button
                v-if="menuItems.length"
                label="Proses Lanjutan"
                icon="pi pi-angle-down"
                icon-pos="right"
                size="small"
                :loading="busy"
                aria-haspopup="true"
                @click="toggleMenu"
              />
              <Menu ref="menuRef" :model="menuItems" popup />
            </div>
            <div class="cv-stats">
              <div class="cv-stat">
                <span class="cv-stat-icon cv-tone--blue"><i class="pi pi-wallet" aria-hidden="true"></i></span>
                <div><span class="cv-stat-label">Nilai berjalan</span><strong>{{ money(nilaiBerjalan) }}</strong></div>
              </div>
              <div class="cv-stat">
                <span class="cv-stat-icon cv-tone--green"><i class="pi pi-chart-line" aria-hidden="true"></i></span>
                <div><span class="cv-stat-label">Progres</span><strong>{{ progres }}%</strong></div>
              </div>
              <div class="cv-stat">
                <span class="cv-stat-icon cv-tone--orange"><i class="pi pi-file" aria-hidden="true"></i></span>
                <div><span class="cv-stat-label">Tertagih</span><strong>{{ money(kpi.nilai_tertagih) }}</strong></div>
              </div>
              <div class="cv-stat">
                <span class="cv-stat-icon cv-tone--purple"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
                <div><span class="cv-stat-label">Dibayar</span><strong>{{ money(kpi.nilai_dibayar) }}</strong></div>
              </div>
            </div>
          </div>
        </section>

        <Tabs v-model:value="tab" class="cv-tabs">
          <TabList>
            <Tab value="ringkasan"><span class="cv-tab"><i class="pi pi-info-circle" aria-hidden="true"></i>Ringkasan</span></Tab>
            <Tab v-for="link in siblingTabs" :key="link.value" :value="link.value">
              <span class="cv-tab"><i :class="link.icon" aria-hidden="true"></i>{{ link.label }}</span>
            </Tab>
            <Tab value="addendum"><span class="cv-tab"><i class="pi pi-file-edit" aria-hidden="true"></i>Addendum</span></Tab>
            <Tab value="dokumen"><span class="cv-tab"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen</span></Tab>
            <Tab value="riwayat"><span class="cv-tab"><i class="pi pi-history" aria-hidden="true"></i>Riwayat</span></Tab>
          </TabList>
          <TabPanels>
            <TabPanel value="ringkasan">
              <div class="cv-grid">
                <section class="cv-card">
                  <h2 class="cv-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i>Informasi</h2>
                  <dl class="cv-dl">
                    <dt>Nomor</dt><dd>{{ detail.contract_nomor || '—' }}</dd>
                    <dt>Penyedia</dt><dd>{{ detail.vendor_nama || '—' }}</dd>
                    <dt>Unit</dt><dd>{{ detail.unit_nama || '—' }}</dd>
                    <dt>Jenis</dt><dd>{{ typeLabel(detail.contract_type) }}</dd>
                    <dt>PIC</dt><dd>{{ detail.pic_nama || '—' }}</dd>
                    <dt>Mulai</dt><dd>{{ tgl(detail.contract_mulai) }}</dd>
                    <dt>Selesai</dt><dd>{{ tgl(detail.contract_selesai) }}</dd>
                    <dt>Nilai awal</dt><dd>{{ money(nilaiAwal) }}</dd>
                    <dt>Nilai berjalan</dt><dd>{{ money(nilaiBerjalan) }}</dd>
                    <dt>Progres</dt><dd>{{ progressMethodLabel(detail.progress_method) }}</dd>
                    <dt>Pembayaran</dt><dd>{{ paymentMethodLabel(detail.payment_method) }}</dd>
                    <dt>Mata uang</dt><dd>{{ detail.contract_mata_uang || '—' }}</dd>
                  </dl>
                  <p v-if="detail.contract_pajak_catatan" class="cv-note">{{ detail.contract_pajak_catatan }}</p>
                  <div class="cv-schedule">
                    <article>
                      <span>Mulai</span>
                      <strong>{{ tgl(detail.contract_mulai) }}</strong>
                      <small>{{ mulaiRelatif || '—' }}</small>
                    </article>
                    <article>
                      <span>Selesai</span>
                      <strong>{{ tgl(detail.contract_selesai) }}</strong>
                      <small>{{ selesaiRelatif || '—' }}</small>
                    </article>
                    <article>
                      <span>Durasi</span>
                      <strong>{{ durasi == null ? '—' : `${durasi} hari` }}</strong>
                      <small>Periode kontrak</small>
                    </article>
                  </div>
                </section>
                <section class="cv-card">
                  <h2 class="cv-card-title"><i class="pi pi-flag" aria-hidden="true"></i>Penutupan pengadaan</h2>
                  <dl class="cv-dl">
                    <dt>PO/SPK</dt>
                    <dd>{{ penutupan.po_spk ? money(penutupan.po_spk.po_spk_nominal) : 'Belum ada' }}</dd>
                    <dt>Status PO/SPK</dt>
                    <dd>{{ penutupan.po_spk?.po_spk_status || '—' }}</dd>
                    <dt>Tanda tangan</dt>
                    <dd>{{ tgl(penutupan.agreement?.agreement_tanggal_tanda_tangan) }}</dd>
                  </dl>
                  <p class="cv-hint">Tagihan disetujui: {{ money(kpi.nilai_disetujui) }}. Angka progres dan pembayaran dilengkapi modul terkait.</p>
                </section>
              </div>
            </TabPanel>

            <TabPanel v-for="link in siblingTabs" :key="link.value" :value="link.value">
              <div class="cv-placeholder">
                <i :class="link.icon" aria-hidden="true"></i>
                <p>Kelola {{ link.label.toLowerCase() }} di modul tersendiri agar data kontrak ini tetap menjadi pusatnya.</p>
                <Button :label="`Buka ${link.label}`" icon="pi pi-external-link" size="small" @click="openSibling(link)" />
              </div>
            </TabPanel>

            <TabPanel value="addendum">
              <div class="cv-doc-head">
                <p class="cv-hint">Nilai awal tetap menjadi baseline. Persetujuan mengubah nilai berjalan dan tanggal yang diajukan. Riwayat progres, pembayaran, dan BAST tidak dihapus.</p>
                <Button v-if="canSubmitAmd" label="Ajukan addendum" icon="pi pi-plus" size="small" @click="openAmendment" />
              </div>
              <dl class="cv-dl">
                <dt>Nilai awal</dt><dd>{{ money(nilaiAwal) }}</dd>
                <dt>Nilai berjalan</dt><dd>{{ money(nilaiBerjalan) }}</dd>
              </dl>
              <ul v-if="addendum.length" class="cv-docs">
                <li v-for="item in addendum" :key="item.contract_amendment_id">
                  <i class="pi pi-file-edit" aria-hidden="true"></i>
                  <div>
                    <strong>{{ item.contract_amendment_nomor }}</strong>
                    <span>
                      {{ amendmentStatusLabel(item.contract_amendment_status) }}
                      · {{ tgl(item.contract_amendment_efektif) }}
                      · {{ money(item.contract_amendment_delta) }}
                    </span>
                    <span>{{ item.contract_amendment_alasan }}</span>
                  </div>
                  <Button
                    v-if="canApproveAmd && item.contract_amendment_status === 'submitted'"
                    label="Setujui"
                    size="small"
                    :loading="busy"
                    @click="decideAmendment(item, 'approve')"
                  />
                  <Button
                    v-if="canApproveAmd && item.contract_amendment_status === 'submitted'"
                    label="Tolak"
                    severity="danger"
                    outlined
                    size="small"
                    :loading="busy"
                    @click="decideAmendment(item, 'reject')"
                  />
                </li>
              </ul>
              <p v-else class="cv-placeholder">Belum ada addendum.</p>
            </TabPanel>

            <TabPanel value="dokumen">
              <div class="cv-doc-head">
                <p class="cv-hint">Pilih berkas di kiri untuk pratinjau. PDF dan gambar tampil di panel kanan. Jenis lain dapat diunduh.</p>
                <Button v-if="canUploadDoc" label="Tambah dokumen" icon="pi pi-plus" size="small" @click="openDocument" />
              </div>
              <div v-if="dokumen.length" class="cv-doc-split">
                <ul class="cv-doc-list">
                  <li v-for="doc in dokumen" :key="doc.contract_document_id">
                    <button
                      type="button"
                      class="cv-doc-item"
                      :class="{ 'cv-doc-item--on': String(doc.contract_document_id) === String(selectedDoc?.contract_document_id) }"
                      @click="selectedDocId = String(doc.contract_document_id)"
                    >
                      <i class="pi pi-file" aria-hidden="true"></i>
                      <div>
                        <strong>{{ doc.contract_document_nama || documentTypeLabel(doc.contract_document_tipe) }}</strong>
                        <span>
                          {{ documentTypeLabel(doc.contract_document_tipe) }}
                          · Versi {{ doc.contract_document_versi }}
                          <template v-if="doc.contract_document_final"> · Final</template>
                        </span>
                      </div>
                    </button>
                    <Button
                      v-if="canUploadDoc && !doc.contract_document_final"
                      icon="pi pi-pencil"
                      severity="secondary"
                      text
                      rounded
                      size="small"
                      aria-label="Ubah dokumen"
                      @click="openDocumentEdit(doc)"
                    />
                  </li>
                </ul>
                <div class="cv-doc-preview">
                  <AppDocumentPreview
                    :url="selectedDoc?.contract_document_url || ''"
                    :file-name="selectedDoc?.contract_document_nama || documentTypeLabel(selectedDoc?.contract_document_tipe)"
                    :mime-or-ext="selectedDoc?.contract_document_url || selectedDoc?.contract_document_nama || ''"
                  />
                </div>
              </div>
              <p v-else class="cv-placeholder">Belum ada dokumen pendukung.</p>
            </TabPanel>

            <TabPanel value="riwayat">
              <Select
                v-model="activityKind"
                :options="activityKindOptions"
                option-label="label"
                option-value="value"
                size="small"
                class="cv-activity-filter"
                aria-label="Jenis aktivitas"
              />
              <ul v-if="aktivitasTampil.length" class="cv-activity">
                <li v-for="(item, idx) in aktivitasTampil" :key="idx">
                  <i :class="item.ikon" aria-hidden="true"></i>
                  <div>
                    <strong>{{ item.judul }}</strong>
                    <span v-if="item.aktor_nama">Oleh {{ item.aktor_nama }}</span>
                  </div>
                  <time>{{ waktu(item.waktu) }}</time>
                </li>
              </ul>
              <p v-else class="cv-placeholder">Belum ada aktivitas tercatat untuk filter ini.</p>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </template>
    </div>

    <AppModalDialog
      v-model:visible="showMeta"
      variant="primary"
      icon="pi pi-pencil"
      title="Ubah data kontrak"
      subtitle="Judul, jenis, unit, metode, dan periode"
      dialog-class="cv-dialog"
      width="min(52rem, 96vw)"
    >
      <Message v-if="metaError" severity="error" :closable="false" class="mb-3">{{ metaError }}</Message>
      <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div class="md:col-span-2">
          <label class="cv-label" for="cv-title">Judul</label>
          <InputText id="cv-title" v-model="form.contract_title" class="w-full" size="small" maxlength="255" />
        </div>
        <div>
          <label class="cv-label" for="cv-type">Jenis</label>
          <Select id="cv-type" v-model="form.contract_type" :options="typeOptions" option-label="label" option-value="value" show-clear placeholder="Pilih jenis" size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-unit">Unit</label>
          <Select id="cv-unit" v-model="form.owner_unit_id" :options="unitSelect" option-label="label" option-value="value" filter show-clear placeholder="Pilih unit" size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-progress">Metode progres</label>
          <Select id="cv-progress" v-model="form.progress_method" :options="progressOptions" option-label="label" option-value="value" show-clear placeholder="Pilih metode" size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-pay">Metode pembayaran</label>
          <Select id="cv-pay" v-model="form.payment_method" :options="paymentOptions" option-label="label" option-value="value" show-clear placeholder="Pilih metode" size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-mulai">Tanggal mulai</label>
          <DatePicker id="cv-mulai" v-model="form.contract_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-selesai">Tanggal selesai</label>
          <DatePicker id="cv-selesai" v-model="form.contract_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-g1">Garansi mulai</label>
          <DatePicker id="cv-g1" v-model="form.contract_garansi_mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-g2">Garansi selesai</label>
          <DatePicker id="cv-g2" v-model="form.contract_garansi_selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-ccy">Mata uang</label>
          <InputText id="cv-ccy" v-model="form.contract_mata_uang" class="w-full" size="small" maxlength="3" />
        </div>
        <div class="md:col-span-2">
          <label class="cv-label" for="cv-pajak">Catatan pajak</label>
          <Textarea id="cv-pajak" v-model="form.contract_pajak_catatan" rows="3" class="w-full" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showMeta = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="busy" @click="saveMeta" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showDoc"
      variant="primary"
      icon="pi pi-paperclip"
      :title="docForm.contract_document_id ? 'Ubah dokumen' : 'Tambah dokumen'"
      subtitle="Tautan berkas, jenis, dan nomor versi"
      dialog-class="cv-dialog"
      width="min(36rem, 96vw)"
    >
      <Message v-if="docError" severity="error" :closable="false" class="mb-3">{{ docError }}</Message>
      <div class="grid grid-cols-1 gap-3">
        <div>
          <label class="cv-label" for="cv-doc-tipe">Jenis <span class="cv-req">*</span></label>
          <Select id="cv-doc-tipe" v-model="docForm.contract_document_tipe" :options="documentTypeOptions" option-label="label" option-value="value" placeholder="Pilih jenis" size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-doc-nama">Nama</label>
          <InputText id="cv-doc-nama" v-model="docForm.contract_document_nama" class="w-full" size="small" maxlength="255" />
        </div>
        <div>
          <label class="cv-label" for="cv-doc-url">Tautan <span class="cv-req">*</span></label>
          <InputText id="cv-doc-url" v-model="docForm.contract_document_url" class="w-full" size="small" placeholder="https://" />
        </div>
        <div>
          <label class="cv-label" for="cv-doc-versi">Versi</label>
          <InputNumber id="cv-doc-versi" v-model="docForm.contract_document_versi" :min="1" :max="999" :use-grouping="false" placeholder="Otomatis" size="small" class="w-full" />
        </div>
        <div v-if="!vendorScope" class="flex items-center gap-2">
          <Checkbox v-model="docForm.contract_document_final" binary input-id="cv-doc-final" />
          <label for="cv-doc-final">Tandai sebagai dokumen final</label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showDoc = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="busy" @click="saveDocument" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showAmd"
      variant="primary"
      icon="pi pi-file-edit"
      title="Ajukan addendum"
      subtitle="Perubahan nilai atau tanggal. Persetujuan hanya menggeser nilai berjalan."
      dialog-class="cv-dialog"
      width="min(36rem, 96vw)"
    >
      <Message v-if="amdError" severity="error" :closable="false" class="mb-3">{{ amdError }}</Message>
      <Message severity="info" :closable="false" class="mb-3">
        Nilai awal tetap {{ money(nilaiAwal) }}.
        Bila disetujui, nilai berjalan menjadi {{ money(previewNilai) }}.
      </Message>
      <div class="grid grid-cols-1 gap-3">
        <div>
          <label class="cv-label" for="cv-amd-alasan">Alasan <span class="cv-req">*</span></label>
          <Textarea id="cv-amd-alasan" v-model="amdForm.alasan" rows="3" class="w-full" auto-resize maxlength="4000" />
        </div>
        <div>
          <label class="cv-label" for="cv-amd-efektif">Tanggal efektif <span class="cv-req">*</span></label>
          <DatePicker id="cv-amd-efektif" v-model="amdForm.efektif" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-amd-delta">Perubahan nilai (Rp) <span class="cv-req">*</span></label>
          <InputNumber id="cv-amd-delta" v-model="amdForm.delta" mode="decimal" locale="id-ID" :min-fraction-digits="0" :max-fraction-digits="2" size="small" class="w-full" />
        </div>
        <div>
          <label class="cv-label" for="cv-amd-url">Tautan dokumen</label>
          <InputText id="cv-amd-url" v-model="amdForm.url" class="w-full" size="small" placeholder="https://" />
        </div>
        <div>
          <label class="cv-label" for="cv-amd-selesai">Tanggal selesai baru</label>
          <DatePicker id="cv-amd-selesai" v-model="amdForm.selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showAmd = false" />
        <Button label="Ajukan" icon="pi pi-send" :loading="busy" @click="saveAmendment" />
      </template>
    </AppModalDialog>
  </div>
</template>
