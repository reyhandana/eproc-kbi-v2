<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import Menu from 'primevue/menu';
import ProgressBar from 'primevue/progressbar';
import ProgressSpinner from 'primevue/progressspinner';
import RadioButton from 'primevue/radiobutton';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useProcurementProcess } from '@/composables/useProcurementProcess';
import {
  clearPendingProcReqView,
  peekPendingProcReqView,
  peekSessionProcReqView,
} from '@/composables/useProcReqView';
import { useRbac } from '@/composables/useRbac';
import { useRequestView } from '@/composables/useRequestView';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import ActivityTimeline from './components/ActivityTimeline.vue';
import ApprovalFlowStepper from './components/ApprovalFlowStepper.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import RepoExplorer from './components/RepoExplorer.vue';
import ReviewPanel from './components/ReviewPanel.vue';
import TahapGantt from './components/TahapGantt.vue';
import UserAvatar from './components/UserAvatar.vue';
import {
  canCancelStatus,
  canDeleteStatus,
  canEditPublishedStatus,
  canEditStatus,
  canPublishStatus,
  canSubmitStatus,
  isPublishScheduled,
} from './components/procReqStatus.js';
import { kontrakStatusLabel } from '~modules/_shared/eprocContractClosureHelpers.ts';
import './procurement-paket-view.css';

// ============================================================
// PROPS
// ============================================================
/** Payload openModule: proc_req_id (+ judul/nomor opsional). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'procurement-paket-view';
/** Modul daftar tujuan tombol kembali (tab Paket Pengadaan). */
const LIST_MODULE_ID = 'procurement-request';

// API + RBAC + toast + formatter + navigasi terkait
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('procurement-paket-edit');
const { can: canProcess } = useRbac('procurement-process');
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const { openProcReqEdit } = useProcReqEdit(MODULE_ID);
const { openProcurementProcess } = useProcurementProcess(MODULE_ID);
const { openRequestView } = useRequestView(MODULE_ID);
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
/** Judul header = name modul (chrome pl-title). */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Detail Paket Pengadaan');

// ============================================================
// STATE
// ============================================================
/** Bundel proc_req_get (+ riwayat perjalanan). */
const detail = ref(null);
/** Sedang memuat. */
const loading = ref(false);
/** Sedang aksi mutasi. */
const busy = ref(false);
/** Error halaman. */
const pageError = ref('');
/** Tab konten aktif. */
const activeTab = ref('items');
/** Menu proses lanjutan. */
const menuRef = ref(null);
/** Dialog batal. */
const showCancel = ref(false);
const cancelAlasan = ref('');
/** Dialog pengumuman langsung / terjadwal. */
const showPublish = ref(false);
/** Mode pengumuman. */
const publishMode = ref('langsung');
/** Waktu terjadwal. */
const publishAt = ref(null);
/** Pohon repositori berkas paket. */
const repoTree = ref([]);
/** Sedang memuat repositori. */
const repoLoading = ref(false);
/** Gagal memuat repositori. */
const repoError = ref('');
/** Repositori paket ini sudah dimuat. */
const repoLoaded = ref(false);
/** Angka muat repositori; jawaban lama diabaikan. */
let repoToken = 0;
/** Konteks approval_get untuk tab Review. */
const approvalCtx = ref(null);
/** Sedang memuat konteks review. */
const approvalLoading = ref(false);
/** Sedang mengirim keputusan review. */
const approvalBusy = ref(false);
/** Galat muat/putuskan review. */
const approvalError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/**
 * Gabungkan prop tab + cadangan memory/session + payload tab aktif di store.
 * (Prop kadang belum terbaca di tick pertama — pola sama seperti form edit.)
 */
function resolvePayload() {
  const fromProps =
    props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const pending = peekPendingProcReqView();
  const session = peekSessionProcReqView();
  const tab = modulesStore.tabs.find((t) => t.id === modulesStore.activeTab);
  const fromTab =
    tab?.module_id === MODULE_ID && tab.payload && typeof tab.payload === 'object'
      ? { ...tab.payload }
      : {};
  return Object.assign({}, session || {}, pending || {}, fromTab, fromProps);
}

/** PK dari payload yang sudah digabung. */
const procReqId = computed(() => String(resolvePayload().proc_req_id ?? '').trim() || null);
/** Tugas review bila dibuka dari inbox Review Paket. */
const approvalTugasId = computed(() => String(resolvePayload().approval_tugas_id ?? '').trim());
/** Modul sumber (untuk tombol kembali). */
const fromModuleId = computed(() => String(resolvePayload().from_module_id ?? '').trim());
/** Dibuka dari Review Paket — mode tinjau. */
const fromApproval = computed(
  () => fromModuleId.value === 'procurement-request-approval' || Boolean(approvalTugasId.value),
);
/** Tampilkan form keputusan di tab Review. */
const showReviewDecide = computed(() => fromApproval.value && Boolean(approvalTugasId.value));
/** Mode baca/tinjau tanpa aksi pemohon. */
const readOnlySource = computed(() => fromApproval.value);
/** Status paket. */
const status = computed(() => String(detail.value?.proc_req_status ?? ''));
/** Item. */
const items = computed(() => (Array.isArray(detail.value?.items) ? detail.value.items : []));
/** Ringkasan hasil pengadaan (null selama paket belum selesai). */
const summaryPengadaan = computed(() => detail.value?.summary_pengadaan ?? null);
/** Tahap. */
const tahap = computed(() => (Array.isArray(detail.value?.tahap) ? detail.value.tahap : []));
/** Peserta vendor (diundang ∪ mendaftar); fallback ke daftar penyedia paket. */
const vendors = computed(() => {
  if (Array.isArray(detail.value?.peserta)) return detail.value.peserta;
  return Array.isArray(detail.value?.vendors) ? detail.value.vendors : [];
});
/** Tim. */
const tim = computed(() => (Array.isArray(detail.value?.tim) ? detail.value.tim : []));
/** Riwayat sejak PR. */
const riwayat = computed(() =>
  Array.isArray(detail.value?.riwayat)
    ? detail.value.riwayat
    : Array.isArray(detail.value?.aktivitas)
      ? detail.value.aktivitas
      : [],
);

/** Agregasi PR sumber untuk kartu & daftar. */
const prAsalGroups = computed(() => {
  const map = new Map();
  for (const it of items.value) {
    for (const s of it.sources ?? []) {
      const id = String(s.request_id ?? '').trim();
      if (!id) continue;
      const nomor = String(s.request_nomor ?? id);
      if (!map.has(id)) {
        map.set(id, {
          request_id: id,
          request_nomor: nomor,
          request_judul: s.request_judul || '',
          unit: s.unit_nama || detail.value?.unit_nama || '—',
          item_count: 0,
          qty: 0,
        });
      }
      const g = map.get(id);
      g.item_count += 1;
      g.qty += Number(s.qty_alokasi ?? 0);
    }
  }
  return [...map.values()];
});

/** Total qty alokasi. */
const totalQty = computed(() => items.value.reduce((a, it) => a + qtyAlokasi(it), 0));

/** Progress % dari langkah approval selesai. */
const progressPct = computed(() => {
  const steps = detail.value?.approval?.steps;
  if (!Array.isArray(steps) || !steps.length) {
    if (status.value === 'disetujui' || status.value === 'menjadi_paket') return 100;
    if (status.value === 'pending') return 25;
    if (status.value === 'draft') return 10;
    return 0;
  }
  const done = steps.filter((s) => s.status === 'disetujui').length;
  return Math.min(100, Math.round((done / steps.length) * 100));
});

/** Tahap pengadaan saat ini: yang sedang berjalan, atau berikutnya, atau "Selesai". */
const tahapSaatIni = computed(() => {
  const rows = tahap.value;
  if (!rows.length) return { nama: '—', sub: 'Jadwal tahapan belum diisi' };
  const nama = (t) => t.tahap_nama || t.nama || '—';
  const st = (t) => String(t.paket_tahap_status || 'pending');
  const total = rows.length;
  const selesai = rows.filter((t) => st(t) === 'closed' || st(t) === 'skipped').length;
  const berjalan = rows.find((t) => st(t) === 'ongoing');
  if (berjalan) {
    const no = rows.indexOf(berjalan) + 1;
    return { nama: nama(berjalan), sub: `Tahap ${no} dari ${total} • sedang berjalan` };
  }
  const berikut = rows.find((t) => st(t) === 'pending');
  if (!berikut) return { nama: 'Semua tahap selesai', sub: `${total} dari ${total} tahap` };
  const no = rows.indexOf(berikut) + 1;
  if (selesai === 0) return { nama: 'Belum dimulai', sub: `Berikutnya: ${nama(berikut)}` };
  return { nama: nama(berikut), sub: `Tahap ${no} dari ${total} • menunggu dibuka` };
});

/** Label tahap persiapan / proses. */
const tahapBadge = computed(() => {
  if (status.value === 'disetujui' || status.value === 'menjadi_paket') return 'Tahap Lanjutan';
  if (status.value === 'pending') return 'Tahap Persiapan';
  if (status.value === 'draft' || status.value === 'dikembalikan') return 'Tahap Persiapan';
  return 'Paket';
});

/** Prioritas mentah (lowercase). */
const prioritasKey = computed(() => String(detail.value?.proc_req_prioritas ?? '').trim().toLowerCase());
/** Label prioritas untuk badge. */
const prioritasLabel = computed(() => {
  const map = { tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah' };
  const raw = String(detail.value?.proc_req_prioritas ?? '').trim();
  return map[prioritasKey.value] || raw || '';
});
/** Nada warna lampu prioritas (circle). */
const prioritasTone = computed(() => {
  if (prioritasKey.value === 'tinggi') return 'tinggi';
  if (prioritasKey.value === 'rendah') return 'rendah';
  if (prioritasKey.value === 'sedang') return 'sedang';
  return 'netral';
});

/** PIC utama (nama · jabatan). */
const picLabel = computed(() => {
  const row = tim.value.find((t) => t.pic_utama) || tim.value.find((t) => t.peran === 'pengadaan');
  if (!row) return '—';
  const nama = String(row.nama || row.username || '').trim();
  const jabatan = String(row.jabatan || '').trim();
  if (nama && jabatan) return `${nama} · ${jabatan}`;
  return nama || jabatan || '—';
});

/** Boleh ubah (user biasa atau superadmin pasca-publish); disembunyikan di mode tinjau. */
const showEdit = computed(() => {
  if (readOnlySource.value) return false;
  const st = status.value;
  if (canEdit('proc_req_update') && canEditStatus(st)) return true;
  if (canEdit('proc_req_update_published') && canEditPublishedStatus(st)) return true;
  return false;
});
/** Boleh buka kertas kerja pengadaan: paket sudah diumumkan (punya tahapan) dan user punya akses modulnya. */
const canOpenProcess = computed(
  () =>
    !readOnlySource.value &&
    canProcess('data_list') &&
    ['published', 'berjalan', 'evaluasi', 'selesai'].includes(status.value),
);

/** Menu proses. */
const menuItems = computed(() => {
  if (readOnlySource.value) return [];
  const itemsMenu = [];
  if (can('proc_req_submit') && canSubmitStatus(status.value)) {
    itemsMenu.push({
      label: status.value === 'dikembalikan' ? 'Ajukan ulang Review' : 'Ajukan Review',
      icon: 'pi pi-send',
      command: () => void handleSubmit(),
    });
  }
  if (can('proc_req_publish') && canPublishStatus(status.value)) {
    itemsMenu.push({
      label: isPublishScheduled(detail.value) ? 'Ubah jadwal pengumuman' : 'Umumkan paket',
      icon: 'pi pi-megaphone',
      command: () => openPublish(),
    });
  }
  if (can('proc_req_cancel') && canCancelStatus(status.value)) {
    itemsMenu.push({ label: 'Batalkan', icon: 'pi pi-ban', command: () => openCancel() });
  }
  if (can('proc_req_delete') && canDeleteStatus(status.value)) {
    if (itemsMenu.length) itemsMenu.push({ separator: true });
    itemsMenu.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'ppv-menu-danger', command: () => void handleDelete() });
  }
  return itemsMenu;
});

/** Tabs konten (+ ikon PrimeIcons). */
const BASE_TABS = [
  { id: 'items', label: 'Item & Konsolidasi PR', icon: 'pi pi-objects-column' },
  { id: 'tahap', label: 'Tahapan Pengadaan', icon: 'pi pi-calendar' },
  { id: 'vendor', label: 'Vendor', icon: 'pi pi-building' },
  { id: 'repositori', label: 'Repositori', icon: 'pi pi-folder-open' },
  { id: 'riwayat', label: 'Riwayat Aktivitas', icon: 'pi pi-history' },
  { id: 'review', label: 'Review', icon: 'pi pi-check-circle' },
];

/** Tabs tampil. Ringkasan di depan bila hasil pengadaan sudah ada; judul menandai paket yang belum selesai. */
const TABS = computed(() =>
  summaryPengadaan.value
    ? [{
        id: 'summary',
        label: summaryPengadaan.value.sementara ? 'Hasil Sementara' : 'Summary Pengadaan',
        icon: 'pi pi-chart-bar',
      }, ...BASE_TABS]
    : BASE_TABS,
);

// ============================================================
// HELPERS
// ============================================================
/** Em dash. */
function dash(v) {
  const s = v == null ? '' : String(v).trim();
  return s || '—';
}

/** Tanggal singkat. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

/** Rupiah. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Qty alokasi item. */
function qtyAlokasi(it) {
  const fromSrc = (it.sources ?? []).reduce((a, s) => a + Number(s.qty_alokasi ?? 0), 0);
  return fromSrc || Number(it.qty ?? 0);
}

/** Qty PR asal (sumber). */
function qtyPr(it) {
  const fromSrc = (it.sources ?? []).reduce((a, s) => a + Number(s.sumber_item_qty ?? s.qty_alokasi ?? 0), 0);
  return fromSrc || Number(it.qty ?? 0);
}

/** Label PR asal di baris item. */
function prAsalLabels(it) {
  const set = new Set();
  for (const s of it.sources ?? []) {
    if (s.request_nomor) set.add(String(s.request_nomor));
    else if (s.request_id) set.add(String(s.request_id));
  }
  return [...set];
}

/** Unit di baris item. */
function unitItem(it) {
  const s = (it.sources ?? [])[0];
  return s?.unit_nama || detail.value?.unit_nama || '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Tab awal dari payload (review bila dari inbox). */
function resolveInitialTab() {
  const requested = String(resolvePayload().initial_tab ?? '').trim();
  if (requested === 'review' || requested === 'persetujuan' || showReviewDecide.value) return 'review';
  if (summaryPengadaan.value) return 'summary';
  return 'items';
}

/** Muat konteks tugas review untuk tab Review. */
async function loadApprovalCtx() {
  if (!showReviewDecide.value || !approvalTugasId.value) {
    approvalCtx.value = null;
    approvalError.value = showReviewDecide.value
      ? 'Tugas review tidak ikut terkirim. Buka ulang dari daftar Review Paket.'
      : '';
    return;
  }
  approvalLoading.value = true;
  approvalError.value = '';
  try {
    const res = await module(MODULE_ID, 'approval', 'get', {
      approval_tugas_id: approvalTugasId.value,
    });
    approvalCtx.value = res?.result ?? res;
  } catch (e) {
    approvalCtx.value = null;
    approvalError.value = formatUserFacingError(e);
  } finally {
    approvalLoading.value = false;
  }
}

/** Kembali ke daftar sumber (Review Paket atau Procurement Request). */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const target = fromApproval.value ? 'procurement-request-approval' : LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(target);
}

/** Kirim keputusan review lalu tutup tab dan kembalikan ke inbox. */
async function handleApprovalDecide({ keputusan, catatan }) {
  if (!approvalTugasId.value) return;
  approvalBusy.value = true;
  approvalError.value = '';
  try {
    const res = await module(MODULE_ID, 'approval', 'decide', {
      approval_tugas_id: approvalTugasId.value,
      keputusan,
      catatan,
    });
    toast.success(res.message || 'Keputusan disimpan.');
    window.dispatchEvent(
      new CustomEvent('fw:proc-req-approval-decided', {
        detail: { proc_req_id: procReqId.value, approval_tugas_id: approvalTugasId.value },
      }),
    );
    await goBack();
  } catch (e) {
    approvalError.value = formatUserFacingError(e);
  } finally {
    approvalBusy.value = false;
  }
}

/** Muat detail. */
async function loadDetail() {
  // nextTick: pastikan prop tab / activeTab store sudah settle.
  await nextTick();
  const id = String(resolvePayload().proc_req_id ?? '').trim();
  if (!id) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  repoLoaded.value = false;
  repoTree.value = [];
  repoError.value = '';
  repoLoading.value = false;
  repoToken += 1;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'get', { proc_req_id: id });
    detail.value = res?.result?.result ?? res?.result ?? res;
    clearPendingProcReqView();
    activeTab.value = resolveInitialTab();
    await loadApprovalCtx();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    detail.value = null;
    approvalCtx.value = null;
  } finally {
    loading.value = false;
  }
}

/** Cetak halaman. */
function printDetail() {
  window.print();
}

/** Buka detail PR sumber. */
function openPr(requestId, judul) {
  openRequestView({ request_id: requestId, request_judul: judul || 'Detail PR' });
}

/** Toggle menu. */
function toggleMenu(ev) {
  menuRef.value?.toggle(ev);
}

/** Ajukan review. */
async function handleSubmit() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan Review?',
    `Paket "${detail.value.proc_req_judul}" akan dikirim ke Kepala Divisi Pengadaan untuk ditinjau.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'submit', { proc_req_id: detail.value.proc_req_id });
    toast.success(res.message || 'Paket diajukan.');
    await loadDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Hapus. */
async function handleDelete() {
  if (!detail.value) return;
  const ok = await confirmDelete('Hapus paket?', `"${detail.value.proc_req_judul}" akan dihapus.`);
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'delete', { proc_req_id: detail.value.proc_req_id });
    toast.success(res.message || 'Paket dihapus.');
    const tabId = modulesStore.activeTab;
    if (tabId) modulesStore.closeTab(tabId);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Buka dialog batal. */
function openCancel() {
  cancelAlasan.value = '';
  showCancel.value = true;
}

/** Buka dialog umumkan. */
function openPublish() {
  publishMode.value = 'langsung';
  const row = detail.value;
  publishAt.value = isPublishScheduled(row) && row?.tgl_publish ? new Date(row.tgl_publish) : null;
  showPublish.value = true;
}

/** Kirim pengumuman menurut mode. */
async function submitPublish() {
  if (!detail.value) return;
  if (publishMode.value === 'terjadwal' && !publishAt.value) {
    toast.warning('Pilih tanggal dan waktu pengumuman.');
    return;
  }
  busy.value = true;
  try {
    const payload = {
      proc_req_id: detail.value.proc_req_id,
      mode: publishMode.value,
    };
    if (publishMode.value === 'terjadwal') {
      payload.tgl_publish = publishAt.value instanceof Date
        ? publishAt.value.toISOString()
        : publishAt.value;
    }
    const res = await module(MODULE_ID, 'proc_req', 'publish', payload);
    toast.success(res.message || (publishMode.value === 'langsung' ? 'Paket diumumkan.' : 'Pengumuman dijadwalkan.'));
    showPublish.value = false;
    await loadDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Kirim batal. */
async function submitCancel() {
  if (!detail.value) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'proc_req', 'cancel', {
      proc_req_id: detail.value.proc_req_id,
      alasan: cancelAlasan.value,
    });
    toast.success(res.message || 'Paket dibatalkan.');
    showCancel.value = false;
    await loadDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Event simpan form. */
function onProcReqSaved(ev) {
  const id = String(ev?.detail?.proc_req_id ?? '');
  if (id && id === procReqId.value) void loadDetail();
}

/** Paket selesai: buka tab Summary otomatis sekali; bila hilang, kembali ke tab Item. */
watch(summaryPengadaan, (now, before) => {
  if (now && !before && !now.sementara && activeTab.value === 'items') activeTab.value = 'summary';
  if (!now && activeTab.value === 'summary') activeTab.value = 'items';
});

/** Muat pohon repositori sekali per paket. */
async function loadRepo() {
  const id = procReqId.value;
  if (!id || repoLoaded.value || repoLoading.value) return;
  const token = ++repoToken;
  repoLoading.value = true;
  repoError.value = '';
  try {
    const res = await module(MODULE_ID, 'repo', 'list', { proc_req_id: id });
    if (token !== repoToken) return;
    const data = res?.result;
    repoTree.value = Array.isArray(data) ? data : data?.result ?? [];
    repoLoaded.value = true;
  } catch (e) {
    if (token !== repoToken) return;
    repoError.value = formatUserFacingError(e);
    repoTree.value = [];
  } finally {
    if (token === repoToken) repoLoading.value = false;
  }
}

/** Buka repositori baru mengambil pohon. */
watch(activeTab, (tab) => {
  if (tab === 'repositori') void loadRepo();
});

// ============================================================
// LIFECYCLE
// ============================================================
watch(procReqId, () => void loadDetail());
onMounted(() => {
  void loadDetail();
  window.addEventListener('fw:proc-req-saved', onProcReqSaved);
});
onUnmounted(() => window.removeEventListener('fw:proc-req-saved', onProcReqSaved));
</script>

<template>
  <div class="module-procurement-paket-view">
    <div class="ppv-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !detail" class="ppv-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="!loading && !procReqId" class="ppv-notfound">
        <i class="pi pi-box" aria-hidden="true"></i>
        <p>
          Belum ada paket yang dipilih. Buka dari
          <a href="#" class="ppv-notfound-link" @click.prevent="goBack">daftar Paket Pengadaan</a>.
        </p>
      </div>

      <template v-else-if="detail">
        <!-- ── Judul + aksi (chrome pl-title, pola request-view) ── -->
        <header class="pl-head no-print">
          <div class="min-w-0">
            <h1 class="pl-title">{{ moduleTitle }}</h1>
          </div>
          <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
            <Button
              :label="fromApproval ? 'Review Paket' : 'Paket Pengadaan'"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              :aria-label="fromApproval ? 'Kembali ke Review Paket' : 'Kembali ke daftar Paket Pengadaan'"
              @click="goBack"
            />
            <Button label="Cetak" icon="pi pi-print" severity="secondary" outlined size="small" @click="printDetail" />
            <Button
              v-if="canOpenProcess"
              label="Proses Pengadaan"
              icon="pi pi-play-circle"
              size="small"
              @click="openProcurementProcess(detail)"
            />
            <Button
              v-if="showEdit"
              label="Ubah"
              icon="pi pi-pencil"
              outlined
              size="small"
              @click="openProcReqEdit(detail)"
            />
            <Button
              v-if="menuItems.length"
              label="Proses Lanjutan"
              icon="pi pi-angle-down"
              icon-pos="right"
              size="small"
              severity="secondary"
              outlined
              :loading="busy"
              @click="toggleMenu"
            />
            <Menu ref="menuRef" :model="menuItems" popup />
          </div>
        </header>

        <!-- ── KPI ── -->
        <section class="ppv-kpi no-print" aria-label="Ringkasan paket">
          <article class="ppv-kpi-card">
            <span class="ppv-kpi-label">Nilai Estimasi Paket</span>
            <strong class="ppv-kpi-value">{{ money(detail.hps) }}</strong>
            <span class="ppv-kpi-sub">Berdasarkan harga estimasi PR</span>
          </article>
          <article class="ppv-kpi-card">
            <span class="ppv-kpi-label">Total Item / Kuantitas</span>
            <strong class="ppv-kpi-value">{{ items.length }} / {{ totalQty }} <span class="ppv-kpi-unit">({{ prAsalGroups.length }} PR)</span></strong>
            <span class="ppv-kpi-sub">Alokasi dari kebutuhan unit</span>
          </article>
          <article class="ppv-kpi-card">
            <span class="ppv-kpi-label">Progress Pengadaan</span>
            <strong class="ppv-kpi-value">{{ progressPct }}%</strong>
            <ProgressBar :value="progressPct" :show-value="false" class="ppv-progress" />
          </article>
          <article class="ppv-kpi-card">
            <span class="ppv-kpi-label">Tahap Saat Ini</span>
            <strong class="ppv-kpi-value ppv-kpi-value--text" :title="tahapSaatIni.nama">{{ tahapSaatIni.nama }}</strong>
            <span class="ppv-kpi-sub">{{ tahapSaatIni.sub }}</span>
          </article>
        </section>

        <!-- ── Identitas ── -->
        <section class="ppv-card ppv-ident">
          <div class="ppv-ident-head">
            <div class="ppv-ident-text min-w-0">
              <h2 class="ppv-ident-title">{{ dash(detail.proc_req_judul) }}</h2>
              <p v-if="detail.proc_req_nomor" class="ppv-ident-nomor">{{ detail.proc_req_nomor }}</p>
            </div>
            <div class="ppv-ident-badges">
              <RefStatusTag :status="status" />
              <Tag :value="tahapBadge" severity="info" rounded />
              <span
                v-if="prioritasLabel"
                class="ppv-prio-badge"
                :class="`ppv-prio-badge--${prioritasTone}`"
              >
                <span class="ppv-prio-dot" aria-hidden="true"></span>
                {{ prioritasLabel }}
              </span>
            </div>
          </div>
          <dl class="ppv-ident-grid">
            <div><dt>Tanggal Dibuat</dt><dd>{{ tgl(detail.created_at) }}</dd></div>
            <div><dt>Metode Pengadaan</dt><dd>{{ dash(detail.metode_nama) }}</dd></div>
            <div><dt>Sumber Anggaran</dt><dd>{{ dash(detail.sumber_anggaran) }}</dd></div>
            <div><dt>PIC Pengadaan</dt><dd>{{ picLabel }}</dd></div>
            <div><dt>Target Selesai</dt><dd>{{ tgl(detail.tgl_selesai) }}</dd></div>
          </dl>
        </section>

        <!-- ── Tabs ── -->
        <nav class="ppv-tabs no-print" role="tablist" aria-label="Bagagian detail paket">
          <button
            v-for="t in TABS"
            :key="t.id"
            type="button"
            role="tab"
            class="ppv-tab"
            :class="{ 'ppv-tab--on': activeTab === t.id }"
            :aria-selected="activeTab === t.id"
            @click="activeTab = t.id"
          >
            <i :class="t.icon" aria-hidden="true"></i>
            <span>{{ t.label }}</span>
          </button>
        </nav>

        <!-- Tab: Summary / hasil sementara -->
        <div v-if="summaryPengadaan" v-show="activeTab === 'summary'" class="ppv-tab-body">
          <section class="ppv-card ppv-sum-winner" :class="{ 'ppv-sum-winner--empty': !summaryPengadaan.pemenang }">
            <div class="ppv-sum-winner-icon" aria-hidden="true"><i class="pi pi-trophy"></i></div>
            <div class="ppv-sum-winner-body">
              <span class="ppv-sum-eyebrow">Pemenang Pengadaan</span>
              <template v-if="summaryPengadaan.pemenang">
                <strong class="ppv-sum-winner-name">{{ dash(summaryPengadaan.pemenang.vendor_nama) }}</strong>
                <span class="ppv-sum-winner-meta">
                  NPWP {{ dash(summaryPengadaan.pemenang.vendor_npwp) }}
                  • Ditetapkan {{ tgl(summaryPengadaan.pemenang.tanggal) }}
                  <template v-if="summaryPengadaan.pemenang.penetap_nama">
                    oleh {{ summaryPengadaan.pemenang.penetap_nama }}<template v-if="summaryPengadaan.pemenang.penetap_jabatan"> ({{ summaryPengadaan.pemenang.penetap_jabatan }})</template>
                  </template>
                </span>
              </template>
              <span v-else class="ppv-sum-winner-meta">{{ summaryPengadaan.sementara ? 'Pemenang belum ditetapkan.' : 'Data penetapan pemenang tidak tersedia.' }}</span>
            </div>
          </section>

          <section class="ppv-kpi" aria-label="Ringkasan hasil">
            <article class="ppv-kpi-card">
              <span class="ppv-kpi-label">Nilai Akhir</span>
              <strong class="ppv-kpi-value">{{ money(summaryPengadaan.nilai_akhir) }}</strong>
              <span class="ppv-kpi-sub">Nilai kontrak / harga akhir negosiasi</span>
            </article>
            <article class="ppv-kpi-card">
              <span class="ppv-kpi-label">Harga Perkiraan (HPS)</span>
              <strong class="ppv-kpi-value">{{ money(summaryPengadaan.hps) }}</strong>
              <span class="ppv-kpi-sub">Nilai estimasi paket</span>
            </article>
            <article class="ppv-kpi-card">
              <span class="ppv-kpi-label">Penghematan</span>
              <strong
                class="ppv-kpi-value"
                :class="{ 'ppv-sum-neg': summaryPengadaan.hemat != null && summaryPengadaan.hemat < 0 }"
              >{{ money(summaryPengadaan.hemat) }}</strong>
              <span class="ppv-kpi-sub">
                {{ summaryPengadaan.hemat_persen != null ? `${summaryPengadaan.hemat_persen}% dari HPS` : 'Belum dapat dihitung' }}
              </span>
            </article>
            <article class="ppv-kpi-card">
              <span class="ppv-kpi-label">Durasi Pengadaan</span>
              <strong class="ppv-kpi-value">{{ summaryPengadaan.durasi_hari != null ? `${summaryPengadaan.durasi_hari} hari` : '—' }}</strong>
              <span class="ppv-kpi-sub">{{ tgl(summaryPengadaan.mulai_pada) }} – {{ tgl(summaryPengadaan.selesai_pada) }}</span>
            </article>
          </section>

          <div class="ppv-sum-grid">
            <section class="ppv-card">
              <h3 class="ppv-card-title">Kontrak &amp; PO/SPK</h3>
              <dl v-if="summaryPengadaan.kontrak" class="ppv-sum-dl">
                <div><dt>Nomor kontrak</dt><dd>{{ dash(summaryPengadaan.kontrak.nomor) }}</dd></div>
                <div><dt>Penyedia</dt><dd>{{ dash(summaryPengadaan.kontrak.vendor_nama) }}</dd></div>
                <div><dt>Nilai kontrak</dt><dd>{{ money(summaryPengadaan.kontrak.nilai) }}</dd></div>
                <div><dt>Masa kontrak</dt><dd>{{ tgl(summaryPengadaan.kontrak.mulai) }} – {{ tgl(summaryPengadaan.kontrak.selesai) }}</dd></div>
                <div><dt>Status kontrak</dt><dd>{{ dash(kontrakStatusLabel(summaryPengadaan.kontrak.status)) }}</dd></div>
                <div><dt>PO/SPK</dt><dd>{{ summaryPengadaan.kontrak.po_jumlah }} dokumen • {{ money(summaryPengadaan.kontrak.po_nominal) }}</dd></div>
              </dl>
              <div v-else class="ppv-empty-inline">Belum ada data kontrak.</div>
            </section>

            <section class="ppv-card">
              <h3 class="ppv-card-title">Partisipasi Penyedia</h3>
              <dl class="ppv-sum-dl">
                <div><dt>Diundang</dt><dd>{{ summaryPengadaan.statistik.diundang }} penyedia</dd></div>
                <div><dt>Mendaftar</dt><dd>{{ summaryPengadaan.statistik.mendaftar }} penyedia</dd></div>
                <div><dt>Mengirim penawaran</dt><dd>{{ summaryPengadaan.statistik.menawar }} penyedia</dd></div>
                <div><dt>Sanggah</dt><dd>{{ summaryPengadaan.statistik.sanggah }}</dd></div>
                <div><dt>Tahapan selesai</dt><dd>{{ summaryPengadaan.statistik.tahap_selesai }} dari {{ summaryPengadaan.statistik.tahap_total }}</dd></div>
              </dl>
            </section>
          </div>

          <section class="ppv-card">
            <h3 class="ppv-card-title">Peringkat Evaluasi</h3>
            <div class="ppv-table-scroll">
              <DataTable :value="summaryPengadaan.evaluasi" data-key="vendor_id" size="small">
                <template #empty><div class="ppv-empty-inline">Belum ada hasil evaluasi.</div></template>
                <Column header="Peringkat" style="width: 6rem"><template #body="{ data }">{{ dash(data.rank) }}</template></Column>
                <Column header="Penyedia" style="min-width: 12rem">
                  <template #body="{ data }">
                    {{ dash(data.vendor_nama) }}
                    <span v-if="data.pemenang" class="ppv-sum-badge">Pemenang</span>
                  </template>
                </Column>
                <Column header="Nilai Akhir" style="width: 8rem"><template #body="{ data }">{{ dash(data.nilai_akhir) }}</template></Column>
              </DataTable>
            </div>
          </section>
        </div>

        <!-- Tab: Item -->
        <div v-show="activeTab === 'items'" class="ppv-tab-body">
          <section class="ppv-card">
            <div class="ppv-card-head">
              <div>
                <h3 class="ppv-card-title">
                  Item Paket Hasil Konsolidasi
                  <span class="ppv-pill">{{ items.length }} item</span>
                </h3>
              </div>
            </div>
            <div class="ppv-table-scroll">
              <DataTable :value="items" data-key="proc_req_item_id" size="small">
                <template #empty><div class="ppv-empty-inline">Belum ada item.</div></template>
                <Column header="Item / Spesifikasi" style="min-width: 14rem">
                  <template #body="{ data }">
                    <strong>{{ data.nama || '—' }}</strong>
                    <span v-if="data.spesifikasi" class="ppv-sub">{{ data.spesifikasi }}</span>
                  </template>
                </Column>
                <Column header="PR Asal" style="min-width: 9rem">
                  <template #body="{ data }">
                    <button
                      v-for="(nomor, i) in prAsalLabels(data)"
                      :key="i"
                      type="button"
                      class="ppv-link"
                      @click="openPr((data.sources || []).find((s) => s.request_nomor === nomor)?.request_id || (data.sources || [])[0]?.request_id, nomor)"
                    >
                      {{ nomor }}
                    </button>
                    <span v-if="!prAsalLabels(data).length">—</span>
                  </template>
                </Column>
                <Column header="Unit" style="min-width: 7rem">
                  <template #body="{ data }">{{ unitItem(data) }}</template>
                </Column>
                <Column header="Qty PR" style="width: 5.5rem">
                  <template #body="{ data }">{{ qtyPr(data) }}</template>
                </Column>
                <Column header="Alokasi" style="width: 5.5rem">
                  <template #body="{ data }"><strong>{{ qtyAlokasi(data) }}</strong></template>
                </Column>
                <Column header="Harga" style="min-width: 8rem">
                  <template #body="{ data }">{{ money(data.harga_satuan) }}</template>
                </Column>
              </DataTable>
            </div>
            <p class="ppv-total">Total Estimasi <strong>{{ money(detail.hps) }}</strong></p>
          </section>

          <section class="ppv-card">
            <h3 class="ppv-card-title">Asal Kebutuhan per PR</h3>
            <ul v-if="prAsalGroups.length" class="ppv-pr-list">
              <li v-for="p in prAsalGroups" :key="p.request_id">
                <button type="button" class="ppv-link" @click="openPr(p.request_id, p.request_judul || p.request_nomor)">
                  {{ p.request_nomor }}
                </button>
                <span class="ppv-pr-meta">{{ p.unit }} · {{ p.item_count }} item</span>
                <strong class="ppv-pr-qty">{{ p.qty }} unit</strong>
              </li>
            </ul>
            <p v-else class="ppv-empty-inline">Tidak ada jejak PR sumber.</p>
          </section>
        </div>

        <!-- Tab: Review -->
        <div v-show="activeTab === 'review'" class="ppv-tab-body">
          <div class="ppv-approve-split">
            <section class="ppv-card">
              <div class="ppv-card-head">
                <div>
                  <h3 class="ppv-card-title">Alur Review Paket</h3>
                  <p class="ppv-card-sub">Tahapan pejabat yang mereview paket ini.</p>
                </div>
              </div>
              <ApprovalFlowStepper :approval="detail.approval" />
            </section>

            <ReviewPanel
              v-if="showReviewDecide"
              :data="approvalCtx"
              :loading="approvalLoading"
              :busy="approvalBusy"
              :error="approvalError"
              @decide="handleApprovalDecide"
            />
            <section v-else class="ppv-card ppv-decide-panel">
              <div class="ppv-card-head">
                <div>
                  <h3 class="ppv-card-title">Keputusan Review</h3>
                  <p class="ppv-card-sub">Form keputusan muncul saat dibuka dari inbox Review Paket.</p>
                </div>
              </div>
              <div v-if="status === 'pending'" class="ppv-decide-placeholder">
                <i class="pi pi-check-circle" aria-hidden="true"></i>
                <p>Paket sedang menunggu review. Buka dari modul Review Paket untuk memutuskan.</p>
                <Button
                  label="Buka Review Paket"
                  icon="pi pi-external-link"
                  size="small"
                  @click="modulesStore.openModule('procurement-request-approval')"
                />
              </div>
              <div v-else-if="status === 'draft' || status === 'dikembalikan'" class="ppv-decide-placeholder">
                <i class="pi pi-send" aria-hidden="true"></i>
                <p>Ajukan Review terlebih dahulu agar alur review dimulai.</p>
              </div>
              <div v-else class="ppv-decide-placeholder">
                <i class="pi pi-info-circle" aria-hidden="true"></i>
                <p>Tidak ada keputusan yang perlu diambil pada status saat ini.</p>
              </div>
            </section>
          </div>
        </div>

        <!-- Tab: Tahap -->
        <div v-show="activeTab === 'tahap'" class="ppv-tab-body">
          <section class="ppv-card">
            <h3 class="ppv-card-title">Tahapan Pengadaan</h3>
            <TahapGantt :items="tahap" />
          </section>
        </div>

        <!-- Tab: Vendor -->
        <div v-show="activeTab === 'vendor'" class="ppv-tab-body">
          <section class="ppv-card">
            <div class="ppv-card-head">
              <div>
                <h3 class="ppv-card-title">
                  Vendor
                  <span v-if="vendors.length" class="ppv-pill">{{ vendors.length }} penyedia</span>
                </h3>
                <p class="ppv-card-sub">Penyedia yang diundang dan/atau sudah mendaftar (mengirim proposal awal) pada paket ini.</p>
              </div>
            </div>
            <ul class="ppv-vendor-legend" aria-label="Keterangan batang tahap">
              <li><i class="ppv-vendor-swatch is-lewat" aria-hidden="true"></i> Sampai tahap ini</li>
              <li><i class="ppv-vendor-swatch is-lewati" aria-hidden="true"></i> Dilewati</li>
              <li><i class="ppv-vendor-swatch is-nanti" aria-hidden="true"></i> Belum sampai</li>
              <li><i class="ppv-vendor-swatch is-gugur" aria-hidden="true"></i> Gugur</li>
            </ul>
            <div class="ppv-table-scroll">
              <DataTable :value="vendors" data-key="vendor_id" size="small">
                <template #empty><div class="ppv-empty-inline">Belum ada penyedia diundang.</div></template>
                <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                <Column header="Penyedia" style="min-width: 12rem"><template #body="{ data }">{{ dash(data.vendor_nama) }}</template></Column>
                <Column header="NPWP" style="min-width: 10rem"><template #body="{ data }">{{ dash(data.vendor_npwp) }}</template></Column>
                <Column header="Diundang" style="min-width: 9rem">
                  <template #body="{ data }">
                    <span v-if="data.diundang" class="ppv-vendor-flag ppv-vendor-flag--yes">
                      <i class="pi pi-check-circle" aria-hidden="true"></i>
                      {{ data.diundang_pada ? tgl(data.diundang_pada) : 'Ya' }}
                    </span>
                    <span v-else class="ppv-vendor-flag ppv-vendor-flag--no">Tidak</span>
                  </template>
                </Column>
                <Column header="Mendaftar" style="min-width: 9rem">
                  <template #body="{ data }">
                    <span v-if="data.mendaftar" class="ppv-vendor-flag ppv-vendor-flag--yes">
                      <i class="pi pi-check-circle" aria-hidden="true"></i>
                      {{ data.mendaftar_pada ? tgl(data.mendaftar_pada) : 'Ya' }}
                    </span>
                    <span v-else class="ppv-vendor-flag ppv-vendor-flag--no">Belum</span>
                  </template>
                </Column>
                <Column header="Nilai" style="min-width: 8rem">
                  <template #body="{ data }">
                    <div class="ppv-vendor-nilai">
                      <strong v-if="data.evaluasi_nilai != null">{{ data.evaluasi_nilai }}</strong>
                      <strong v-else-if="data.kualifikasi_skor != null">{{ data.kualifikasi_skor }}</strong>
                      <span v-else>—</span>
                      <span v-if="data.evaluasi_rank != null" class="ppv-vendor-nilai-sub">Peringkat {{ data.evaluasi_rank }}</span>
                    </div>
                  </template>
                </Column>
                <Column header="Hasil" style="min-width: 10rem">
                  <template #body="{ data }">
                    <span v-if="data.kualifikasi_hasil === 'gugur'" class="ppv-vendor-tahap-gugur">Gugur</span>
                    <span v-else-if="data.kualifikasi_hasil === 'lolos'" class="ppv-vendor-flag ppv-vendor-flag--yes">Lolos</span>
                    <span v-else-if="data.kualifikasi_hasil === 'menunggu'">Menunggu</span>
                    <span v-else>—</span>
                    <p v-if="data.kualifikasi_alasan" class="ppv-vendor-alasan">{{ data.kualifikasi_alasan }}</p>
                  </template>
                </Column>
                <Column header="Tahap" style="min-width: 16rem">
                  <template #body="{ data }">
                    <div class="ppv-vendor-tahap">
                      <div class="ppv-vendor-tahap-label">
                        <strong>{{ data.tahap_nama || 'Belum mulai' }}</strong>
                        <span v-if="data.tahap_gugur" class="ppv-vendor-tahap-gugur">Gugur</span>
                      </div>
                      <div
                        v-if="data.tahap_langkah?.length"
                        class="ppv-vendor-bar"
                        role="img"
                        :aria-label="`Progres ${data.vendor_nama || 'penyedia'} sampai ${data.tahap_nama || 'belum mulai'}`"
                      >
                        <span
                          v-for="(langkah, i) in data.tahap_langkah"
                          :key="`${langkah.kode}-${i}`"
                          :class="`is-${langkah.keadaan}`"
                          :title="langkah.nama"
                        />
                      </div>
                    </div>
                  </template>
                </Column>
              </DataTable>
            </div>
          </section>

          <section class="ppv-card">
            <div class="ppv-card-head">
              <div>
                <h3 class="ppv-card-title">
                  Tim Pengadaan
                  <span v-if="tim.length" class="ppv-pill">{{ tim.length }} anggota</span>
                </h3>
                <p class="ppv-card-sub">Anggota yang mengelola paket ini.</p>
              </div>
            </div>
            <div v-if="tim.length" class="ppv-tim-grid">
              <article
                v-for="m in tim"
                :key="m.proc_req_tim_id || m.paket_tim_id || m.user_id"
                class="ppv-tim-card"
                :class="{ 'ppv-tim-card--pic': m.pic_utama || m.peran === 'pengadaan' }"
              >
                <UserAvatar :name="m.nama || m.username || '?'" size="md" />
                <div class="ppv-tim-body">
                  <div class="ppv-tim-name-row">
                    <strong class="ppv-tim-name">{{ dash(m.nama || m.username) }}</strong>
                    <span v-if="m.pic_utama || m.peran === 'pengadaan'" class="ppv-tim-badge">PIC</span>
                  </div>
                  <p class="ppv-tim-jabatan">{{ dash(m.jabatan) }}</p>
                  <p v-if="m.organisasi_nama" class="ppv-tim-unit">{{ m.organisasi_nama }}</p>
                </div>
              </article>
            </div>
            <p v-else class="ppv-empty-inline">Belum ada anggota tim.</p>
          </section>
        </div>

        <!-- Tab: Repositori -->
        <div v-show="activeTab === 'repositori'" class="ppv-tab-body">
          <RepoExplorer
            v-if="activeTab === 'repositori'"
            :nodes="repoTree"
            :loading="repoLoading"
            :error="repoError"
          />
        </div>

        <!-- Tab: Riwayat -->
        <div v-show="activeTab === 'riwayat'" class="ppv-tab-body">
          <section class="ppv-card">
            <div class="ppv-card-head">
              <div>
                <h3 class="ppv-card-title">
                  Riwayat Aktivitas
                  <span v-if="riwayat.length" class="ppv-pill">{{ riwayat.length }} peristiwa</span>
                </h3>
                <p class="ppv-card-sub">
                  Timeline perjalanan sejak Purchase Request hingga paket pengadaan saat ini (dari lama ke baru).
                </p>
              </div>
            </div>
            <ActivityTimeline :items="riwayat" order="journey" />
          </section>
        </div>
      </template>
    </div>

    <AppModalDialog
      v-model:visible="showPublish"
      variant="primary"
      icon="pi pi-megaphone"
      title="Umumkan paket"
      subtitle="Pilih pengumuman langsung atau jadwalkan waktu tayang"
      size="md"
    >
      <div class="pr-form pr-publish">
        <div class="pr-publish-modes">
          <label class="pr-publish-mode">
            <RadioButton v-model="publishMode" input-id="ppv-pub-langsung" value="langsung" />
            <span>
              <strong>Langsung</strong>
              <small>Status menjadi Diumumkan sekarang; masuk katalog tender.</small>
            </span>
          </label>
          <label class="pr-publish-mode">
            <RadioButton v-model="publishMode" input-id="ppv-pub-jadwal" value="terjadwal" />
            <span>
              <strong>Terjadwal</strong>
              <small>Tetap Disetujui sampai waktu yang dipilih; naik otomatis setelahnya.</small>
            </span>
          </label>
        </div>
        <div v-if="publishMode === 'terjadwal'" class="pr-publish-at">
          <label for="ppv-tgl-publish">Tanggal &amp; waktu pengumuman <span class="ppv-req">*</span></label>
          <DatePicker
            id="ppv-tgl-publish"
            v-model="publishAt"
            show-time
            hour-format="24"
            date-format="dd MM yy"
            show-icon
            size="small"
            class="w-full"
            :min-date="new Date()"
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showPublish = false" />
        <Button
          :label="publishMode === 'langsung' ? 'Umumkan sekarang' : 'Simpan jadwal'"
          icon="pi pi-megaphone"
          :loading="busy"
          @click="submitPublish"
        />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showCancel"
      variant="danger"
      icon="pi pi-ban"
      title="Batalkan paket"
      subtitle="Alokasi ke sumber PR akan dilepas"
      size="md"
    >
      <label for="ppv-cancel">Alasan pembatalan <span class="ppv-req">*</span></label>
      <Textarea id="ppv-cancel" v-model="cancelAlasan" rows="3" class="w-full" />
      <template #footer>
        <Button label="Kembali" severity="secondary" outlined @click="showCancel = false" />
        <Button label="Batalkan" severity="danger" :loading="busy" @click="submitCancel" />
      </template>
    </AppModalDialog>
  </div>
</template>
