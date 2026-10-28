<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useRequestEdit } from '@/composables/useRequestEdit';
import {
  clearPendingRequestView,
  peekPendingRequestView,
  peekSessionRequestView,
} from '@/composables/useRequestView';
import { useRequestWorkContext } from '@/composables/useRequestWorkContext';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import ActivityTimeline from './components/ActivityTimeline.vue';
import ApprovalFlowStepper from './components/ApprovalFlowStepper.vue';
import PeninjauanPanel from './components/PeninjauanPanel.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus } from './components/requestStatus.js';
import './request-view.css';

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
const MODULE_ID = 'request-view';
/** Modul daftar tujuan tombol kembali (tab Purchase Request). */
const LIST_MODULE_ID = 'request';

// Dispatcher API + RBAC view/edit + toast + konfirmasi + formatter + store tab
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('request-edit');
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const { openRequestEdit } = useRequestEdit(MODULE_ID);
const { openProcReqCreate } = useProcReqEdit(MODULE_ID);
const { can: canProcReq } = useRbac('procurement-request-edit');
const auth = useAuthStore();
const modulesStore = useModulesStore();
/** Penempatan jabatan aktif untuk scope organisasi request. */
const { withWorkContext, loadJabatanOptions } = useRequestWorkContext('request');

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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Detail Request');
/** Subjudul = description; kosong = disembunyikan. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());

// ============================================================
// STATE
// ============================================================
/**
 * Gabungkan prop tab + cadangan memory/session + payload tab aktif di store.
 * (Prop kadang belum terbaca di tick pertama — pola sama procurement-paket-view.)
 */
function resolvePayload() {
  const fromProps =
    props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const pending = peekPendingRequestView();
  const session = peekSessionRequestView();
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object'
      ? { ...tab.payload }
      : {};
  return Object.assign({}, session || {}, pending || {}, fromTab, fromProps);
}

/** PK request dari payload yang sudah digabung. */
const requestId = computed(() => String(resolvePayload().request_id ?? '').trim() || null);
/** ID tugas approval bila dibuka dari inbox request-approval. */
const approvalTugasId = computed(() => String(resolvePayload().approval_tugas_id ?? '').trim() || null);
/** Modul sumber pembuka tab. */
const fromModuleId = computed(() => String(resolvePayload().from_module_id ?? '').trim());
/** Sedang memuat bundel detail. */
const loading = ref(false);
/** Sedang menjalankan aksi (ajukan / hapus). */
const busy = ref(false);
/** Error muat detail. */
const pageError = ref('');
/** Bundel request_get (termasuk approval + aktivitas). */
const detail = ref(null);
/** Ringkasan flag tenant (form mandiri aktif). */
const summary = ref(null);
/** Menu popup Proses Lanjutan. */
const menuRef = ref(null);
/** Tab aktif (SSOT konten). */
const activeTab = ref('ringkasan');
/** Dokumen terpilih untuk pratinjau di Ringkasan. */
const selectedDocId = ref(null);
/** Konteks approval_get untuk tab Peninjauan. */
const approvalCtx = ref(null);
/** Sedang memuat konteks peninjauan. */
const approvalLoading = ref(false);
/** Sedang mengirim keputusan peninjauan. */
const approvalBusy = ref(false);
/** Galat muat/putuskan peninjauan. */
const approvalError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Status request saat ini. */
const status = computed(() => String(detail.value?.request_status ?? ''));
/** Dibuka dari monitoring pengadaan — kembali ke daftar itu. */
const backToMonitoring = computed(() => fromModuleId.value === 'request-monitoring');
/** Dibuka dari inbox approval — tampilkan tab Peninjauan. */
const fromApproval = computed(() => fromModuleId.value === 'request-approval' || Boolean(approvalTugasId.value));
/** Mode baca/tinjau tanpa aksi pemohon. */
const readOnlySource = computed(() => backToMonitoring.value || fromApproval.value);
/** Tampilkan tab Peninjauan bila dibuka dari inbox dengan tugas. */
const showPeninjauanTab = computed(() => fromApproval.value && Boolean(approvalTugasId.value));
/** Form mandiri aktif. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Tombol Ubah hanya untuk draft/revisi, dan tidak dari pantauan/approval. */
const showEdit = computed(
  () => !readOnlySource.value && standaloneActive.value && canEdit('request_update') && canEditStatus(status.value),
);
/** Tampilkan "tidak ditemukan" bila tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !requestId.value);
/** Boleh buat Procurement Request setelah disetujui + hak form ProcReq. */
const canBuatProcReq = computed(
  () => !readOnlySource.value && status.value === 'disetujui' && canProcReq('proc_req_insert'),
);

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  if (readOnlySource.value) return [];
  const items = [];
  if (can('request_submit') && standaloneActive.value && canSubmitStatus(status.value)) {
    items.push({
      label: status.value === 'dikembalikan' ? 'Ajukan ulang' : 'Ajukan persetujuan',
      icon: 'pi pi-send',
      command: () => void submitRequest(),
    });
  }
  if (can('request_delete') && canDeleteStatus(status.value)) {
    if (items.length) items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => void deleteRequest() });
  }
  return items;
});

/** Field pelaksanaan/anggaran tambahan (request_detail + fallback header). */
const reqExtra = computed(() => {
  const r = detail.value;
  if (!r) return {};
  const d = r.detail && typeof r.detail === 'object' ? r.detail : {};
  return {
    ...d,
    request_lokasi: d.request_lokasi ?? r.request_lokasi,
    request_justifikasi: d.request_justifikasi ?? r.request_justifikasi,
  };
});

/** Baris daftar kebutuhan datar (gabungan semua lingkup). */
const kebutuhanItems = computed(() => {
  const rows = [];
  for (const L of detail.value?.lingkup || []) {
    for (const it of L.items || []) {
      rows.push(it);
    }
  }
  return rows;
});

/** Total estimasi dari rincian kebutuhan. */
const totalEstimasi = computed(() =>
  kebutuhanItems.value.reduce((sum, it) => sum + Number(it.request_lingkup_item_subtotal || 0), 0),
);

/** Nilai pagu numerik atau null. */
const paguNum = computed(() => {
  const v = detail.value?.request_pagu;
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
});

/** Selisih pagu − estimasi (null jika pagu tidak valid). */
const selisihPagu = computed(() => {
  if (paguNum.value == null || paguNum.value <= 0) return null;
  return paguNum.value - totalEstimasi.value;
});

/** Persen selisih terhadap pagu (null jika tidak terhitung). */
const selisihPersen = computed(() => {
  if (selisihPagu.value == null || !paguNum.value) return null;
  return (selisihPagu.value / paguNum.value) * 100;
});

/** Label ringkas di bawah KPI selisih. */
const selisihHint = computed(() => {
  if (selisihPersen.value == null) return 'Pagu belum diisi';
  const pct = Math.abs(selisihPersen.value).toFixed(2);
  if (selisihPagu.value >= 0) return `${pct}% di bawah pagu`;
  return `${pct}% di atas pagu`;
});

/** Hint KPI total estimasi (jumlah baris kebutuhan). */
const estimasiHint = computed(() => {
  const n = kebutuhanItems.value.length;
  if (!n) return 'Belum ada item';
  return `${n} item kebutuhan`;
});

/** Hint KPI pagu (sumber anggaran). */
const paguHint = computed(() => dash(detail.value?.request_sumber_anggaran) || 'Sumber anggaran');

/** Daftar calon vendor usulan. */
const calonVendors = computed(() => detail.value?.vendors || []);
/** Apakah unit punya calon vendor. */
const punyaCalonVendor = computed(() => {
  const flag = detail.value?.request_punya_calon_vendor;
  if (flag === true || flag === 1 || flag === '1' || flag === 't') return true;
  if (flag === false || flag === 0 || flag === '0' || flag === 'f') return false;
  return calonVendors.value.length > 0;
});

/** Label metode usulan. */
const metodeLabel = computed(() => {
  const m = detail.value?.metode;
  return m?.metode_nama || detail.value?.metode_nama || null;
});

/** Prioritas mentah (normalisasi lowercase). */
const prioritasKey = computed(() => String(detail.value?.request_prioritas ?? '').trim().toLowerCase());
/** Label prioritas tampilan. */
const prioritasLabel = computed(() => {
  const map = { tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah', normal: 'Normal' };
  const raw = String(detail.value?.request_prioritas ?? '').trim();
  return map[prioritasKey.value] || raw || '—';
});

/** Label kategori tampilan. */
const kategoriLabel = computed(
  () => detail.value?.request_kategori || detail.value?.jenis_pengadaan?.jenis_pengadaan_nama || null,
);

/** Paket terkait dari alokasi (aktif diutamakan). */
const linkedPakets = computed(() => {
  const rows = Array.isArray(detail.value?.proc_req) ? detail.value.proc_req : [];
  return rows.filter((r) => r && r.proc_req_id);
});

/** Ada paket terkait → tampilkan badge proses pengadaan. */
const showProsesPengadaan = computed(() => linkedPakets.value.length > 0);

/** Riwayat perjalanan PR → paket sampai tahap saat ini. */
const aktivitas = computed(() => detail.value?.aktivitas ?? []);

/** Lima aktivitas terbaru (baru → lama) untuk sidebar Ringkasan. */
const aktivitasTerbaru = computed(() => {
  const ms = (x) => {
    const t = Date.parse(String(x?.waktu ?? ''));
    return Number.isFinite(t) ? t : 0;
  };
  return [...aktivitas.value].sort((a, b) => ms(b) - ms(a)).slice(0, 5);
});

/** Daftar dokumen lampiran. */
const dokumenList = computed(() => (Array.isArray(detail.value?.dokumen) ? detail.value.dokumen : []));

/** Dokumen aktif untuk AppDocumentPreview. */
const selectedDoc = computed(() => {
  const id = selectedDocId.value;
  if (!id) return dokumenList.value[0] || null;
  return dokumenList.value.find((d) => String(d.request_dokumen_id) === String(id)) || dokumenList.value[0] || null;
});

/** Ada peringatan revisi/penolakan + catatan approver terakhir. */
const catatanApprover = computed(() => {
  if (status.value !== 'dikembalikan' && status.value !== 'ditolak') return '';
  const steps = detail.value?.approval?.steps ?? [];
  const last = [...steps].reverse().find((s) => s.catatan && (s.status === 'dikembalikan' || s.status === 'ditolak'));
  return last ? `${last.approver_nama || 'Approver'}: ${last.catatan}` : '';
});

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Tanggal pendek (mockup: 21 Okt 2026). */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

/** Badge status calon vendor: urutan pertama = direkomendasikan. */
function vendorBadge(index) {
  return index === 0
    ? { label: 'Direkomendasikan', severity: 'success' }
    : { label: 'Alternatif', severity: 'info' };
}

/** Kelas ikon berkas menurut nama/jenis. */
function fileIconClass(doc) {
  const name = `${doc?.request_dokumen_nama || ''} ${doc?.request_dokumen_jenis || ''} ${doc?.request_dokumen_url || ''}`.toLowerCase();
  if (name.includes('pdf')) return 'rv-file-icon--pdf';
  if (name.includes('doc') || name.includes('word')) return 'rv-file-icon--doc';
  if (name.includes('xls') || name.includes('sheet')) return 'rv-file-icon--xls';
  if (name.includes('png') || name.includes('jpg') || name.includes('jpeg') || name.includes('image')) return 'rv-file-icon--img';
  return 'rv-file-icon--other';
}

/** Ikon PrimeIcons untuk jenis berkas. */
function filePiIcon(doc) {
  const name = `${doc?.request_dokumen_nama || ''} ${doc?.request_dokumen_jenis || ''}`.toLowerCase();
  if (name.includes('pdf')) return 'pi pi-file-pdf';
  if (name.includes('doc')) return 'pi pi-file-word';
  if (name.includes('xls')) return 'pi pi-file-excel';
  if (name.includes('png') || name.includes('jpg') || name.includes('jpeg')) return 'pi pi-image';
  return 'pi pi-file';
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Tutup tab detail lalu aktifkan daftar asal (approval / monitoring / Purchase Request). */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const target = fromApproval.value
    ? 'request-approval'
    : backToMonitoring.value
      ? 'request-monitoring'
      : LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(target);
}

/** Tab awal dari payload (peninjauan bila dari inbox). */
function resolveInitialTab() {
  if (!approvalTugasId.value) return 'ringkasan';
  const requested = String(resolvePayload().initial_tab ?? '').trim();
  if (requested === 'peninjauan' || fromApproval.value) return 'peninjauan';
  return 'ringkasan';
}

/** Cetak halaman detail. */
function printDetail() {
  window.print();
}

/** Salin nomor PR ke clipboard. */
async function copyNomor() {
  const nomor = String(detail.value?.request_nomor ?? '').trim();
  if (!nomor) {
    toast.warning('Nomor PR belum tersedia.');
    return;
  }
  try {
    await navigator.clipboard.writeText(nomor);
    toast.success('Nomor PR disalin.');
  } catch {
    toast.error('Gagal menyalin nomor. Salin secara manual dari layar.');
  }
}

/** Pindah ke tab Riwayat aktivitas. */
function goRiwayatTab() {
  activeTab.value = 'riwayat';
}

/** Pilih dokumen untuk pratinjau. */
function selectDoc(doc) {
  selectedDocId.value = doc?.request_dokumen_id ?? null;
}

/** Buka form buat Procurement Request (setelah PR disetujui). */
function buatProcReq() {
  if (!canBuatProcReq.value) return;
  const row = detail.value;
  const requestId = String(row?.request_id ?? '').trim();
  if (!requestId) {
    toast.error('Data Purchase Request belum siap. Muat ulang halaman lalu coba lagi.');
    return;
  }
  openProcReqCreate({
    pola: 'pr_langsung',
    title: `ProcReq dari ${row?.request_nomor || 'PR'}`,
    request_ids: [requestId],
    request_seed: [row],
  });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat konteks tugas approval untuk tab Peninjauan. */
async function loadApprovalCtx() {
  if (!showPeninjauanTab.value || !approvalTugasId.value) {
    approvalCtx.value = null;
    approvalError.value = showPeninjauanTab.value
      ? 'Tugas persetujuan tidak ikut terkirim. Buka ulang dari daftar Approval Purchase Request.'
      : '';
    return;
  }
  approvalLoading.value = true;
  approvalError.value = '';
  try {
    const res = await module(
      MODULE_ID,
      'approval',
      'get',
      withWorkContext({ approval_tugas_id: approvalTugasId.value }),
    );
    approvalCtx.value = res?.result ?? res;
  } catch (e) {
    approvalCtx.value = null;
    approvalError.value = formatUserFacingError(e);
  } finally {
    approvalLoading.value = false;
  }
}

/** Muat detail + meta flag (+ konteks peninjauan bila perlu). */
async function loadProfile() {
  if (!requestId.value) {
    detail.value = null;
    selectedDocId.value = null;
    approvalCtx.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    await loadJabatanOptions();
    const meta = await module(MODULE_ID, 'data', 'list', withWorkContext({}));
    summary.value = meta?.result ?? meta;
    const getPayload = withWorkContext({ request_id: requestId.value });
    if (approvalTugasId.value) {
      getPayload.approval_tugas_id = approvalTugasId.value;
    }
    const res = await module(MODULE_ID, 'request', 'get', getPayload);
    detail.value = res?.result ?? res;
    const docs = Array.isArray(detail.value?.dokumen) ? detail.value.dokumen : [];
    selectedDocId.value = docs[0]?.request_dokumen_id ?? null;
    // Bersihkan cadangan hanya jika prop/tab sudah membawa PK (hindari hilang id setelah clear).
    if (props.payload?.request_id || modulesStore.tabs.find((t) => t.id === modulesStore.activeTab)?.payload?.request_id) {
      clearPendingRequestView();
    }
    await loadApprovalCtx();
  } catch (e) {
    detail.value = null;
    selectedDocId.value = null;
    approvalCtx.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Kirim keputusan peninjauan lalu tutup tab dan kembalikan ke inbox. */
async function handleApprovalDecide({ keputusan, catatan, next_routing }) {
  if (!approvalTugasId.value) return;
  approvalBusy.value = true;
  approvalError.value = '';
  try {
    const payload = withWorkContext({
      approval_tugas_id: approvalTugasId.value,
      keputusan,
      catatan,
    });
    if (next_routing?.selected_option_id) {
      payload.next_routing = next_routing;
    }
    const res = await module(MODULE_ID, 'approval', 'decide', payload);
    toast.success(res.message || 'Keputusan disimpan.');
    window.dispatchEvent(
      new CustomEvent('fw:request-approval-decided', {
        detail: { request_id: requestId.value, approval_tugas_id: approvalTugasId.value },
      }),
    );
    await goBack();
  } catch (e) {
    approvalError.value = formatUserFacingError(e);
  } finally {
    approvalBusy.value = false;
  }
}

/** Ajukan request untuk persetujuan setelah konfirmasi. */
async function submitRequest() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Request "${detail.value.request_judul}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'request',
      'submit',
      withWorkContext({ request_id: detail.value.request_id }),
    );
    toast.success(res.message || 'Request diajukan.');
    window.dispatchEvent(new CustomEvent('fw:request-saved', { detail: { request_id: detail.value.request_id } }));
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Hapus request setelah konfirmasi, lalu tutup tab detail. */
async function deleteRequest() {
  if (!detail.value) return;
  const ok = await confirmDelete('Hapus request?', `Request "${detail.value.request_judul}" akan dihapus.`);
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(
      MODULE_ID,
      'request',
      'delete',
      withWorkContext({ request_id: detail.value.request_id }),
    );
    toast.success(res.message || 'Request dihapus.');
    window.dispatchEvent(new CustomEvent('fw:request-saved', { detail: { request_id: detail.value.request_id } }));
    goBack();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Muat ulang bila form/daftar menyimpan request yang sama. */
function onRequestSaved(ev) {
  const id = String(ev?.detail?.request_id ?? '');
  if (id && id === requestId.value) void loadProfile();
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(
  () => [props.payload?.request_id, props.payload?.approval_tugas_id, requestId.value],
  () => {
    activeTab.value = resolveInitialTab();
    void loadProfile();
  },
);

onMounted(() => {
  activeTab.value = resolveInitialTab();
  void loadProfile();
  window.addEventListener('fw:request-saved', onRequestSaved);
});

onUnmounted(() => window.removeEventListener('fw:request-saved', onRequestSaved));
</script>

<template>
  <div class="module-request-view">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !detail" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="showNotFound" class="rv-notfound">
        <i class="pi pi-file-edit" aria-hidden="true"></i>
        <p>
          Belum ada request yang dipilih. Buka dari
          <a href="#" class="rv-notfound-link" @click.prevent="goBack">daftar Purchase Request</a>.
        </p>
      </div>

      <template v-else-if="detail">
        <!-- ── Judul + aksi (pola sama modul request / plan) ── -->
        <header class="pl-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ moduleTitle }}</h1>
            <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
          </div>
          <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
            <Button
              label="Kembali"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              :aria-label="
                fromApproval
                  ? 'Kembali ke Approval Purchase Request'
                  : backToMonitoring
                    ? 'Kembali ke monitoring Purchase Request'
                    : 'Kembali ke daftar Purchase Request'
              "
              @click="goBack"
            />
            <Button
              label="Salin nomor"
              icon="pi pi-copy"
              severity="secondary"
              outlined
              size="small"
              :disabled="!detail.request_nomor"
              @click="copyNomor"
            />
            <Button label="Cetak PR" icon="pi pi-print" size="small" class="rv-btn-primary" @click="printDetail" />
            <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="openRequestEdit(detail)" />
            <Button
              v-if="menuItems.length"
              label="Proses Lanjutan"
              icon="pi pi-angle-down"
              icon-pos="right"
              size="small"
              severity="secondary"
              outlined
              :loading="busy"
              aria-haspopup="true"
              @click="toggleMenu"
            />
            <Menu ref="menuRef" :model="menuItems" popup />
          </div>
        </header>

        <!-- ── Identitas (pola procurement-paket-view) ── -->
        <section class="rv-ident pl-d-card">
          <div class="rv-ident-head">
            <div class="rv-ident-text min-w-0">
              <h2 class="rv-ident-title">{{ dash(detail.request_judul) }}</h2>
              <p v-if="detail.request_nomor" class="rv-ident-nomor">{{ detail.request_nomor }}</p>
            </div>
            <div class="rv-ident-badges">
              <RefStatusTag :status="status" />
              <span v-if="showProsesPengadaan" class="rv-badge-proses">
                <i class="pi pi-box" aria-hidden="true"></i>
                Proses pengadaan
              </span>
            </div>
          </div>
          <dl class="rv-ident-grid">
            <div><dt>Unit</dt><dd>{{ dash(detail.unit_nama || detail.unit_id) }}</dd></div>
            <div><dt>Pemohon</dt><dd>{{ dash(detail.pemohon_nama) }}</dd></div>
            <div><dt>Tanggal Request</dt><dd>{{ tgl(detail.request_tanggal) }}</dd></div>
            <div><dt>Kategori</dt><dd>{{ dash(kategoriLabel) }}</dd></div>
            <div><dt>Sumber Anggaran</dt><dd>{{ dash(detail.request_sumber_anggaran) }}</dd></div>
          </dl>
          <p v-if="status === 'pending'" class="rv-meta-hint">
            <span class="rv-meta-lamp rv-meta-lamp--amber" aria-hidden="true" />
            Request sedang menunggu persetujuan dan tidak dapat diubah sampai ada keputusan.
          </p>
        </section>

        <Message v-if="catatanApprover" severity="warn" :closable="false">
          {{ status === 'ditolak' ? 'Request ditolak.' : 'Request dikembalikan untuk revisi.' }} {{ catatanApprover }}
        </Message>

        <!-- ── KPI ── -->
        <section class="rv-kpis" aria-label="Ringkasan angka">
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--blue" aria-hidden="true"><i class="pi pi-wallet" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Total estimasi</span>
              <strong class="rv-kpi-value">{{ money(totalEstimasi) }}</strong>
              <span class="rv-kpi-hint">{{ estimasiHint }}</span>
            </div>
          </article>
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--green" aria-hidden="true"><i class="pi pi-chart-bar" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Pagu anggaran</span>
              <strong class="rv-kpi-value">{{ money(detail.request_pagu) }}</strong>
              <span class="rv-kpi-hint">{{ paguHint }}</span>
            </div>
          </article>
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--teal" aria-hidden="true"><i class="pi pi-check-circle" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Selisih pagu &amp; estimasi</span>
              <strong class="rv-kpi-value">{{ selisihPagu == null ? '—' : money(selisihPagu) }}</strong>
              <span class="rv-kpi-hint">{{ selisihHint }}</span>
            </div>
          </article>
          <article class="rv-kpi">
            <span class="rv-kpi-icon rv-kpi-icon--orange" aria-hidden="true"><i class="pi pi-calendar" /></span>
            <div class="rv-kpi-body">
              <span class="rv-kpi-label">Tanggal dibutuhkan</span>
              <strong class="rv-kpi-value">{{ tgl(detail.request_tanggal_dibutuhkan) }}</strong>
              <span class="rv-kpi-hint">Prioritas: {{ prioritasLabel }}</span>
            </div>
          </article>
        </section>

        <!-- ── Tabs SSOT ── -->
        <Tabs v-model:value="activeTab" class="rv-tabs">
          <TabList>
            <Tab value="ringkasan">
              <span class="rv-tab"><i class="pi pi-th-large" aria-hidden="true"></i>Ringkasan</span>
            </Tab>
            <Tab value="kebutuhan">
              <span class="rv-tab">
                <i class="pi pi-list" aria-hidden="true"></i>
                Daftar kebutuhan
                <span v-if="kebutuhanItems.length" class="rv-tab-count">({{ kebutuhanItems.length }})</span>
              </span>
            </Tab>
            <Tab value="persetujuan">
              <span class="rv-tab"><i class="pi pi-sitemap" aria-hidden="true"></i>Persetujuan</span>
            </Tab>
            <Tab value="riwayat">
              <span class="rv-tab">
                <i class="pi pi-history" aria-hidden="true"></i>
                Riwayat aktivitas
                <span v-if="aktivitas.length" class="rv-tab-count">({{ aktivitas.length }})</span>
              </span>
            </Tab>
            <Tab v-if="showPeninjauanTab" value="peninjauan">
              <span class="rv-tab"><i class="pi pi-clipboard" aria-hidden="true"></i>Peninjauan</span>
            </Tab>
          </TabList>
          <TabPanels>
            <!-- Ringkasan -->
            <TabPanel value="ringkasan">
              <div class="rv-ringkasan-grid">
                <div class="rv-ringkasan-main">
                  <section class="pl-d-card">
                    <h2 class="pl-d-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i>Informasi permintaan</h2>
                    <div class="rv-info-grid">
                      <div class="rv-info-col">
                        <div class="rv-info-row">
                          <span class="rv-info-label">Unit pemohon</span>
                          <span class="rv-info-value">{{ dash(detail.unit_nama || detail.unit_id) }}</span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Nama pemohon</span>
                          <span class="rv-info-value">{{ dash(detail.pemohon_nama) }}</span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Tanggal permintaan</span>
                          <span class="rv-info-value">{{ tgl(detail.request_tanggal) }}</span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Prioritas</span>
                          <span class="rv-info-value" :class="{ 'rv-prio--tinggi': prioritasKey === 'tinggi' }">{{ prioritasLabel }}</span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Sumber anggaran</span>
                          <span class="rv-info-value">{{ dash(detail.request_sumber_anggaran) }}</span>
                        </div>
                      </div>
                      <div class="rv-info-col">
                        <div class="rv-info-row">
                          <span class="rv-info-label">Lokasi penggunaan</span>
                          <span class="rv-info-value">{{ dash(reqExtra.request_lokasi) }}</span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Kategori</span>
                          <span class="rv-info-value">{{ dash(kategoriLabel) }}</span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Metode usulan</span>
                          <span class="rv-info-value">
                            {{ dash(metodeLabel) }}
                            <Tag v-if="metodeLabel" value="Usulan unit" severity="secondary" rounded class="rv-inline-tag" />
                          </span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Calon vendor</span>
                          <span class="rv-info-value">
                            {{ punyaCalonVendor ? 'Ya — kandidat dari unit' : 'Tidak' }}
                          </span>
                        </div>
                        <div class="rv-info-row">
                          <span class="rv-info-label">Justifikasi</span>
                          <span class="rv-info-value">{{ reqExtra.request_justifikasi || 'Belum diisi' }}</span>
                        </div>
                      </div>
                    </div>
                    <div class="rv-info-tujuan">
                      <span class="rv-info-label">Tujuan pengadaan</span>
                      <p class="rv-info-value">{{ detail.request_deskripsi || detail.request_judul || '—' }}</p>
                    </div>
                  </section>

                  <section class="pl-d-card">
                    <div class="rv-preferensi-head">
                      <h2 class="pl-d-card-title m-0"><i class="pi pi-building" aria-hidden="true"></i>Preferensi pengadaan</h2>
                      <span class="rv-preferensi-badge">Opsional</span>
                    </div>
                    <p class="rv-preferensi-sub">
                      Usulan metode: <strong>{{ dash(metodeLabel) }}</strong>
                      <template v-if="!punyaCalonVendor"> · Unit tidak mengusulkan calon vendor.</template>
                      <template v-else> · Ada {{ calonVendors.length }} calon vendor dari unit.</template>
                    </p>
                    <div v-if="punyaCalonVendor && calonVendors.length" class="pl-table-scroll">
                      <DataTable :value="calonVendors" data-key="request_vendor_id" size="small" class="rv-table">
                        <Column header="Vendor" style="min-width: 11rem">
                          <template #body="{ data }">
                            <strong>{{ dash(data.request_vendor_nama || data.master_vendor_nama) }}</strong>
                          </template>
                        </Column>
                        <Column header="Status" style="width: 10rem">
                          <template #body="{ index }">
                            <Tag
                              :value="vendorBadge(index).label"
                              :severity="vendorBadge(index).severity"
                              rounded
                              class="rv-vendor-tag"
                            />
                          </template>
                        </Column>
                        <Column header="Estimasi" style="width: 9rem">
                          <template #body="{ data }">{{ money(data.request_vendor_estimasi_harga) }}</template>
                        </Column>
                      </DataTable>
                    </div>
                  </section>

                  <section class="pl-d-card">
                    <div class="rv-doc-head">
                      <h2 class="pl-d-card-title m-0"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen &amp; lampiran</h2>
                      <span class="rv-doc-count">{{ dokumenList.length }} berkas</span>
                    </div>
                    <div v-if="dokumenList.length" class="rv-doc-layout">
                      <ul class="rv-files">
                        <li
                          v-for="doc in dokumenList"
                          :key="doc.request_dokumen_id"
                          class="rv-file"
                          :class="{ 'rv-file--active': selectedDoc && selectedDoc.request_dokumen_id === doc.request_dokumen_id }"
                          role="button"
                          tabindex="0"
                          @click="selectDoc(doc)"
                          @keydown.enter.prevent="selectDoc(doc)"
                        >
                          <span class="rv-file-icon" :class="fileIconClass(doc)" aria-hidden="true">
                            <i :class="filePiIcon(doc)" />
                          </span>
                          <div class="rv-file-main min-w-0">
                            <strong class="rv-file-name">{{ dash(doc.request_dokumen_nama || doc.request_dokumen_jenis) }}</strong>
                            <span class="rv-file-meta">
                              {{ dash(doc.request_dokumen_jenis) }}
                              <template v-if="doc.request_dokumen_tanggal"> · {{ tgl(doc.request_dokumen_tanggal) }}</template>
                            </span>
                          </div>
                          <a
                            v-if="doc.request_dokumen_url"
                            :href="doc.request_dokumen_url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="rv-file-dl"
                            aria-label="Unduh lampiran"
                            @click.stop
                          >
                            <i class="pi pi-download" aria-hidden="true"></i>
                          </a>
                        </li>
                      </ul>
                      <div class="rv-doc-preview">
                        <AppDocumentPreview
                          v-if="selectedDoc"
                          :url="selectedDoc.request_dokumen_url || ''"
                          :file-name="selectedDoc.request_dokumen_nama || ''"
                          :mime-or-ext="selectedDoc.request_dokumen_jenis || ''"
                        />
                      </div>
                    </div>
                    <div v-else class="rv-empty">
                      <i class="pi pi-folder-open" aria-hidden="true"></i>
                      <p>Belum ada lampiran</p>
                    </div>
                  </section>
                </div>

                <aside class="rv-ringkasan-side">
                  <section class="pl-d-card">
                    <h2 class="pl-d-card-title"><i class="pi pi-flag" aria-hidden="true"></i>Status &amp; proses</h2>
                    <ActivityTimeline :items="aktivitas" />
                  </section>
                  <section class="pl-d-card">
                    <h2 class="pl-d-card-title"><i class="pi pi-bolt" aria-hidden="true"></i>Aktivitas terbaru</h2>
                    <ul v-if="aktivitasTerbaru.length" class="rv-latest">
                      <li v-for="(a, i) in aktivitasTerbaru" :key="`latest-${i}-${a.waktu}`" class="rv-latest-item">
                        <span class="rv-latest-dot" :class="`rv-latest-dot--${a.nada || 'info'}`" aria-hidden="true" />
                        <div class="rv-latest-body">
                          <strong>{{ a.judul || 'Aktivitas' }}</strong>
                          <span class="pl-sub">{{ a.aktor_nama || 'Sistem' }} · {{ a.waktu ? tgl(a.waktu) : '—' }}</span>
                        </div>
                      </li>
                    </ul>
                    <p v-else class="rv-flow-empty">Belum ada aktivitas.</p>
                    <button type="button" class="rv-link-btn" @click="goRiwayatTab">Lihat semua aktivitas</button>
                  </section>
                </aside>
              </div>
            </TabPanel>

            <!-- Daftar kebutuhan -->
            <TabPanel value="kebutuhan">
              <section class="pl-d-card">
                <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Daftar kebutuhan</h2>
                <div class="pl-table-scroll">
                  <DataTable :value="kebutuhanItems" data-key="request_lingkup_item_id" size="small" class="rv-table">
                    <template #empty>
                      <div class="rv-empty">
                        <i class="pi pi-inbox" aria-hidden="true"></i>
                        <p>Belum ada daftar kebutuhan.</p>
                      </div>
                    </template>
                    <Column header="No" style="width: 3rem">
                      <template #body="{ index }">{{ index + 1 }}</template>
                    </Column>
                    <Column header="Nama Barang / Jasa" style="min-width: 12rem">
                      <template #body="{ data }">
                        <strong>{{ dash(data.request_lingkup_item_nama) }}</strong>
                      </template>
                    </Column>
                    <Column header="Spesifikasi" style="min-width: 14rem">
                      <template #body="{ data }">
                        <span class="rv-spec">{{ data.request_lingkup_item_spesifikasi || '—' }}</span>
                      </template>
                    </Column>
                    <Column header="Qty" style="width: 4.5rem">
                      <template #body="{ data }">
                        <span class="pl-d-qty">{{ data.request_lingkup_item_qty ?? '—' }}</span>
                      </template>
                    </Column>
                    <Column field="request_lingkup_item_satuan" header="Satuan" style="width: 5.5rem" />
                    <Column header="Estimasi Harga" style="width: 9.5rem">
                      <template #body="{ data }">{{ money(data.request_lingkup_item_harga_satuan) }}</template>
                    </Column>
                    <Column header="Subtotal" style="width: 9.5rem">
                      <template #body="{ data }">
                        <strong>{{ money(data.request_lingkup_item_subtotal) }}</strong>
                      </template>
                    </Column>
                  </DataTable>
                </div>
                <div v-if="kebutuhanItems.length" class="rv-total-bar">
                  <span class="rv-total-label">Total Estimasi</span>
                  <strong class="rv-total-value">{{ money(totalEstimasi) }}</strong>
                </div>
              </section>
            </TabPanel>

            <!-- Persetujuan -->
            <TabPanel value="persetujuan">
              <Message v-if="catatanApprover" severity="warn" :closable="false" class="mb-3">
                {{ status === 'ditolak' ? 'Request ditolak.' : 'Request dikembalikan untuk revisi.' }} {{ catatanApprover }}
              </Message>
              <section class="pl-d-card">
                <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Alur persetujuan</h2>
                <ApprovalFlowStepper :approval="detail.approval" />
              </section>
            </TabPanel>

            <!-- Riwayat -->
            <TabPanel value="riwayat">
              <section class="pl-d-card">
                <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat aktivitas</h2>
                <ActivityTimeline :items="aktivitas" />
              </section>
            </TabPanel>

            <!-- Peninjauan (dari request-approval) -->
            <TabPanel v-if="showPeninjauanTab" value="peninjauan">
              <PeninjauanPanel
                :data="approvalCtx"
                :loading="approvalLoading"
                :busy="approvalBusy"
                :error="approvalError"
                @decide="handleApprovalDecide"
              />
            </TabPanel>
          </TabPanels>
        </Tabs>

        <!-- ── Footer aksi ProcReq ── -->
        <footer v-if="!readOnlySource" class="rv-footer">
          <Button
            label="Buat Procurement Requisition"
            icon="pi pi-plus"
            size="small"
            class="rv-btn-primary"
            :disabled="!canBuatProcReq"
            @click="buatProcReq"
          />
          <p class="rv-footer-hint">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <template v-if="canBuatProcReq">Purchase Request sudah disetujui — klik tombol untuk membuat Procurement Request.</template>
            <template v-else>Dapat dibuat setelah seluruh proses persetujuan selesai.</template>
          </p>
        </footer>
      </template>
    </div>
  </div>
</template>
