<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import { useApi } from '@/composables/useApi';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import MilestoneDialog from './components/MilestoneDialog.vue';
import ProgressListView from './components/ProgressListView.vue';
import ReportDialog from './components/ReportDialog.vue';
import WeightDialog from './components/WeightDialog.vue';
import { validateMilestoneForSave, validateReportForSave, validateVerifyForSave, validateWeightBatch } from './form-rules';
import './contract-progress.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-progress';

/** Dispatcher API, hak akses, dan umpan balik layar. */
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatNumber } = useUtils();
const auth = useAuthStore();

/** Kartu ringkasan daftar, tersembunyi sampai diminta. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();

/** Konteks tab, biasanya contract_id dari hub pelaksanaan. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat milestone. */
const loading = ref(false);
/** Sedang memuat laporan. */
const reportLoading = ref(false);
/** Dialog laporan milestone terbuka. */
const showReports = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Baris milestone. */
const rows = ref([]);
/** Total milestone sesuai filter status. */
const total = ref(0);
/** Halaman milestone. */
const page = ref(1);
/** Baris per halaman milestone. */
const limit = ref(20);
/** Kata kunci yang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah dipakai query. */
const appliedKeyword = ref('');
/** Filter status milestone; kosong = semua. */
const filterStatus = ref('');
/** Kontrak dari tab atau pilihan baris. */
const contractId = ref('');
/** Judul kontrak dari payload tab. */
const contractTitle = ref('');
/** Urutan kolom yang diminta server. */
const sortField = ref('');
/** Arah urutan asc/desc. */
const sortOrder = ref('');
/** Ringkasan hitungan dan progres resmi. */
const summary = ref({});
/** Milestone yang sedang dibuka laporannya. */
const selected = ref(null);
/** Laporan milestone terpilih. */
const reports = ref([]);
/** Total laporan. */
const reportTotal = ref(0);
/** Halaman laporan. */
const reportPage = ref(1);
/** Laporan yang sedang diverifikasi atau dijadikan dasar versi baru. */
const selectedReport = ref(null);
/** Dialog tambah/ubah milestone. */
const showMilestone = ref(false);
/** Pesan galat di dalam dialog milestone. */
const milestoneError = ref('');
/** Dialog susunan bobot. */
const showWeights = ref(false);
/** Pesan galat dialog bobot. */
const weightError = ref('');
/** Baris bobot yang diedit sekaligus. */
const weightRows = ref([]);
/** Pesan galat form laporan / verifikasi. */
const reportError = ref('');

/** Form milestone. */
const milestoneForm = reactive({
  contract_id: '',
  contract_milestone_id: '',
  judul: '',
  bobot: null,
  urutan: null,
  mulai: null,
  selesai: null,
  jatuh_tempo: null,
  pic_user_id: '',
  deliverable: '',
  aktif: true,
});

/** Form laporan vendor / PIC. */
const reportForm = reactive({
  periode: null,
  klaim: null,
  volume: null,
  uraian: '',
  bukti_url: '',
});

/** Form keputusan pengawas. */
const verifyForm = reactive({
  decision: '',
  approved_progress: null,
  catatan: '',
});

/** Pilihan status milestone. */
const statusOptions = [
  { label: 'Belum mulai', value: 'not_started' },
  { label: 'Berjalan', value: 'in_progress' },
  { label: 'Menunggu verifikasi', value: 'awaiting_verification' },
  { label: 'Perlu revisi', value: 'revision_required' },
  { label: 'Terverifikasi', value: 'verified' },
  { label: 'Selesai', value: 'completed' },
];

/** Pilihan keputusan verifikasi. */
const decisionOptions = [
  { label: 'Diterima', value: 'accepted' },
  { label: 'Diterima sebagian', value: 'partial' },
  { label: 'Diminta revisi', value: 'revision_required' },
  { label: 'Ditolak', value: 'rejected' },
];

/** Pilihan jumlah baris. */
const limitOptions = [10, 20, 50];

/** Boleh mengatur milestone. */
const canEdit = computed(() => can('milestone_upsert'));
/** Boleh menyimpan susunan bobot. */
const canWeights = computed(() => can('milestone_reorder_weights'));
/** Boleh mengajukan laporan. */
const canSubmit = computed(() => can('progress_submit'));
/** Boleh memverifikasi. */
const canVerify = computed(() => can('progress_verify'));
/** Kontrak yang dipakai form (filter tab atau baris terpilih). */
const activeContractId = computed(() => contractId.value || selected.value?.contract_id || '');
/** Jumlah halaman milestone. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value) || 1));
/** Jumlah halaman laporan. */
const reportPageCount = computed(() => Math.max(1, Math.ceil(reportTotal.value / 10) || 1));
/** Rentang baris yang sedang tampil. */
const rowRange = computed(() => {
  if (!total.value) return '0 dari 0';
  const start = (page.value - 1) * limit.value + 1;
  const end = Math.min(page.value * limit.value, total.value);
  return `${start}–${end} dari ${total.value}`;
});
/** Progres resmi untuk kartu, atau strip bila daftar lintas kontrak. */
const officialText = computed(() => {
  const value = summary.value?.official_progress;
  if (value == null || value === '') return '—';
  return `${formatNumber(Number(value), 2)}%`;
});
/** Laporan terpilih masih bisa diubah lalu diajukan ulang. */
const reportMode = computed(() => {
  const status = selectedReport.value?.progress_report_status;
  if (status === 'approved' || status === 'rejected') return 'new_version';
  if (status === 'draft' || status === 'revision_required') return 'update';
  return 'create';
});
/** Tombol ajukan aktif. */
const canSubmitCurrent = computed(() => {
  if (!canSubmit.value || !selected.value) return false;
  const status = selectedReport.value?.progress_report_status;
  return !status || status === 'draft' || status === 'revision_required' || status === 'approved' || status === 'rejected';
});
/** Panel verifikasi untuk laporan yang sedang menunggu. */
const canVerifyCurrent = computed(() => {
  if (!canVerify.value || !selectedReport.value) return false;
  const status = selectedReport.value.progress_report_status;
  return status === 'submitted' || status === 'under_review';
});

// ============================================================
// HELPERS
// ============================================================
/** Cari metadata modul di pohon boot. */
function findAuthModuleById(nodes, moduleId) {
  const id = String(moduleId ?? '').trim();
  if (!id || !Array.isArray(nodes)) return null;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    if (String(node.module_id ?? '') === id) return node;
    const found = findAuthModuleById(node.children, moduleId);
    if (found) return found;
  }
  return null;
}

/** Baris menu untuk judul layar. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul dari metadata modul. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Monitoring Progres');
/** Subjudul dari metadata modul. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim() || 'Milestone, laporan progres, dan verifikasi.');
/** Grup menu pada breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

/** Payload daftar: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Jendela nomor halaman, maksimal lima. */
function pageWindow(current, pages) {
  const last = Math.max(Number(pages) || 1, 1);
  const start = Math.max(1, Math.min(current - 2, last - 4));
  const end = Math.min(last, start + 4);
  const out = [];
  for (let i = start; i <= end; i += 1) out.push(i);
  return out;
}

/** Nomor halaman milestone yang ditampilkan. */
const milestonePages = computed(() => pageWindow(page.value, pageCount.value));
/** Nomor halaman laporan yang ditampilkan. */
const reportPages = computed(() => pageWindow(reportPage.value, reportPageCount.value));

/** Ubah DatePicker menjadi tanggal kalender. */
function toIsoDate(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** DatePicker dari nilai server. */
function asDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Salin kontrak pembuka tab. */
function applyPayload(payload) {
  const id = String(payload?.contract_id ?? '').trim();
  contractId.value = id;
  contractTitle.value = String(payload?.title ?? '').trim();
}

/** Kosongkan form milestone. */
function resetMilestoneForm() {
  milestoneForm.contract_id = activeContractId.value;
  milestoneForm.contract_milestone_id = '';
  milestoneForm.judul = '';
  milestoneForm.bobot = null;
  milestoneForm.urutan = null;
  milestoneForm.mulai = null;
  milestoneForm.selesai = null;
  milestoneForm.jatuh_tempo = null;
  milestoneForm.pic_user_id = '';
  milestoneForm.deliverable = '';
  milestoneForm.aktif = true;
}

/** Isi form dari baris yang diubah. */
function fillMilestoneForm(row) {
  milestoneForm.contract_id = row?.contract_id ?? '';
  milestoneForm.contract_milestone_id = row?.contract_milestone_id ?? '';
  milestoneForm.judul = row?.contract_milestone_judul ?? '';
  milestoneForm.bobot = row?.contract_milestone_bobot ?? null;
  milestoneForm.urutan = row?.contract_milestone_urutan ?? null;
  milestoneForm.mulai = asDate(row?.contract_milestone_mulai);
  milestoneForm.selesai = asDate(row?.contract_milestone_selesai);
  milestoneForm.jatuh_tempo = asDate(row?.contract_milestone_jatuh_tempo);
  milestoneForm.pic_user_id = row?.pic_user_id ?? '';
  milestoneForm.deliverable = row?.contract_milestone_deliverable ?? '';
  milestoneForm.aktif = row?.contract_milestone_aktif !== false;
}

/** Kosongkan isian laporan. */
function resetReportForm() {
  reportForm.periode = null;
  reportForm.klaim = null;
  reportForm.volume = null;
  reportForm.uraian = '';
  reportForm.bukti_url = '';
  verifyForm.decision = '';
  verifyForm.approved_progress = null;
  verifyForm.catatan = '';
  reportError.value = '';
}

// ============================================================
// DATA
// ============================================================
/** Muat daftar milestone sesuai filter. */
async function loadMilestones() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'milestone', 'list', {
      page: page.value,
      limit: limit.value,
      keyword: keyword.value || undefined,
      status: filterStatus.value || undefined,
      contract_id: contractId.value || undefined,
      sort_field: sortField.value || undefined,
      sort_order: sortOrder.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
    summary.value = res.summary ?? {};
    appliedKeyword.value = keyword.value.trim();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Muat laporan milestone yang sedang dipilih. */
async function loadReports() {
  if (!selected.value?.contract_milestone_id) {
    reports.value = [];
    reportTotal.value = 0;
    return;
  }
  reportLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'progress', 'list', {
      page: reportPage.value,
      limit: 10,
      contract_id: selected.value.contract_id,
      contract_milestone_id: selected.value.contract_milestone_id,
    });
    reports.value = unwrapList(res.result);
    reportTotal.value = Number(res.total ?? 0);
    if (selectedReport.value) {
      const fresh = reports.value.find((row) => row.progress_report_id === selectedReport.value.progress_report_id);
      selectedReport.value = fresh ?? null;
    } else if (canVerify.value) {
      const pending = reports.value.find((row) => row.progress_report_status === 'submitted' || row.progress_report_status === 'under_review');
      if (pending) selectedReport.value = pending;
    }
  } catch (e) {
    reportError.value = formatUserFacingError(e);
    reports.value = [];
  } finally {
    reportLoading.value = false;
  }
}

/** Terapkan cari dan filter. */
function applyFilters() {
  page.value = 1;
  selected.value = null;
  selectedReport.value = null;
  showReports.value = false;
  void loadMilestones();
}

/** Pindah halaman milestone. */
function goPage(next) {
  const target = Math.min(Math.max(next, 1), pageCount.value);
  if (target === page.value) return;
  page.value = target;
  void loadMilestones();
}

/** Ubah jumlah baris lalu muat dari halaman pertama. */
function onLimitChange() {
  page.value = 1;
  void loadMilestones();
}

/** Urutan kolom diproses server. */
function onSort(event) {
  const map = {
    contract_milestone_urutan: 'urutan',
    contract_milestone_judul: 'judul',
    contract_milestone_bobot: 'bobot',
    contract_milestone_jatuh_tempo: 'jatuh_tempo',
    contract_milestone_status: 'status',
  };
  sortField.value = map[event.sortField] || '';
  sortOrder.value = event.sortOrder === -1 ? 'desc' : event.sortOrder === 1 ? 'asc' : '';
  page.value = 1;
  void loadMilestones();
}

/** Buka dialog laporan satu milestone. */
function selectMilestone(row) {
  selected.value = row;
  selectedReport.value = null;
  reportPage.value = 1;
  resetReportForm();
  showReports.value = true;
  void loadReports();
}

/** Pindah halaman laporan. */
function goReportPage(next) {
  const target = Math.min(Math.max(next, 1), reportPageCount.value);
  if (target === reportPage.value) return;
  reportPage.value = target;
  void loadReports();
}

/** Pilih laporan untuk verifikasi atau versi baru. */
function selectReport(row) {
  selectedReport.value = row;
  reportError.value = '';
  if (row?.progress_report_status === 'revision_required' || row?.progress_report_status === 'draft') {
    reportForm.periode = asDate(row.progress_report_periode);
    reportForm.klaim = row.progress_report_klaim;
    reportForm.volume = row.progress_report_volume;
    reportForm.uraian = row.progress_report_uraian ?? '';
    reportForm.bukti_url = row.progress_report_bukti_url ?? '';
  }
}

/** Buka dialog milestone baru. */
function openCreate() {
  if (!activeContractId.value) {
    pageError.value = 'Buka progres dari detail kontrak untuk menambah milestone.';
    return;
  }
  resetMilestoneForm();
  milestoneError.value = '';
  showMilestone.value = true;
}

/** Buka dialog ubah milestone. */
function openEdit(row) {
  fillMilestoneForm(row);
  milestoneError.value = '';
  showMilestone.value = true;
}

/** Simpan satu milestone. */
async function saveMilestone() {
  const message = validateMilestoneForSave(milestoneForm);
  if (message) {
    milestoneError.value = message;
    return;
  }
  saving.value = true;
  milestoneError.value = '';
  try {
    const res = await module(MODULE_ID, 'milestone', 'upsert', {
      contract_id: milestoneForm.contract_id || activeContractId.value,
      contract_milestone_id: milestoneForm.contract_milestone_id || undefined,
      judul: milestoneForm.judul,
      bobot: milestoneForm.bobot,
      urutan: milestoneForm.urutan,
      mulai: toIsoDate(milestoneForm.mulai) || null,
      selesai: toIsoDate(milestoneForm.selesai) || null,
      jatuh_tempo: toIsoDate(milestoneForm.jatuh_tempo) || null,
      pic_user_id: milestoneForm.pic_user_id || null,
      deliverable: milestoneForm.deliverable || null,
      aktif: milestoneForm.aktif,
    });
    toast.success(res.message || 'Milestone berhasil disimpan.');
    showMilestone.value = false;
    await loadMilestones();
  } catch (e) {
    milestoneError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Muat seluruh milestone kontrak lalu buka dialog bobot. */
async function openWeights() {
  const id = activeContractId.value;
  if (!id) {
    pageError.value = 'Pilih kontrak terlebih dahulu untuk mengatur bobot.';
    return;
  }
  weightError.value = '';
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'milestone', 'list', { contract_id: id, page: 1, limit: 200 });
    weightRows.value = unwrapList(res.result).map((row) => ({
      contract_milestone_id: row.contract_milestone_id,
      judul: row.contract_milestone_judul,
      bobot: row.contract_milestone_bobot,
      urutan: row.contract_milestone_urutan,
      active: row.contract_milestone_aktif !== false,
    }));
    showWeights.value = true;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Simpan bobot sekaligus. Yang aktif harus berjumlah 100%. */
async function saveWeights() {
  const message = validateWeightBatch(weightRows.value.map((row) => ({ weight: row.bobot, active: row.active })));
  if (message) {
    weightError.value = message;
    return;
  }
  saving.value = true;
  weightError.value = '';
  try {
    const res = await module(MODULE_ID, 'milestone', 'reorder_weights', {
      contract_id: activeContractId.value,
      items: weightRows.value.map((row) => ({
        contract_milestone_id: row.contract_milestone_id,
        bobot: row.bobot,
        urutan: row.urutan,
      })),
    });
    toast.success(res.message || 'Bobot milestone berhasil disimpan.');
    showWeights.value = false;
    await loadMilestones();
  } catch (e) {
    weightError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Ajukan laporan atau versi baru. */
async function submitReport() {
  const message = validateReportForSave({
    periode: toIsoDate(reportForm.periode),
    klaim: reportForm.klaim,
    uraian: reportForm.uraian,
    verified_so_far: selected.value?.verified_percent ?? 0,
  });
  if (message) {
    reportError.value = message;
    return;
  }
  const baseId = reportMode.value === 'create' ? undefined : selectedReport.value?.progress_report_id;
  saving.value = true;
  reportError.value = '';
  try {
    const res = await module(MODULE_ID, 'progress', 'submit', {
      contract_id: selected.value.contract_id,
      contract_milestone_id: selected.value.contract_milestone_id,
      progress_report_id: baseId,
      periode: toIsoDate(reportForm.periode),
      klaim: reportForm.klaim,
      volume: reportForm.volume,
      uraian: reportForm.uraian,
      bukti_url: reportForm.bukti_url || null,
    });
    toast.success(res.message || 'Laporan progres berhasil diajukan.');
    resetReportForm();
    selectedReport.value = null;
    await Promise.all([loadMilestones(), loadReports()]);
  } catch (e) {
    reportError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Simpan keputusan verifikasi. */
async function verifyReport() {
  const message = validateVerifyForSave({
    decision: verifyForm.decision,
    approved_progress: verifyForm.approved_progress,
    catatan: verifyForm.catatan,
    klaim: selectedReport.value?.progress_report_klaim,
  });
  if (message) {
    reportError.value = message;
    return;
  }
  const ok = await confirm('Simpan verifikasi?', 'Progres resmi hanya dihitung dari laporan yang disahkan.');
  if (!ok) return;
  saving.value = true;
  reportError.value = '';
  try {
    const res = await module(MODULE_ID, 'progress', 'verify', {
      progress_report_id: selectedReport.value.progress_report_id,
      decision: verifyForm.decision,
      approved_progress: verifyForm.decision === 'accepted' || verifyForm.decision === 'partial'
        ? verifyForm.approved_progress
        : null,
      catatan: verifyForm.catatan || null,
    });
    toast.success(res.message || 'Verifikasi progres berhasil disimpan.');
    resetReportForm();
    selectedReport.value = null;
    await Promise.all([loadMilestones(), loadReports()]);
  } catch (e) {
    reportError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
  applyPayload(props.payload);
  void loadMilestones();
});

watch(() => props.payload?.contract_id, () => {
  applyPayload(props.payload);
  page.value = 1;
  selected.value = null;
  selectedReport.value = null;
  showReports.value = false;
  void loadMilestones();
});
</script>

<template>
  <div class="module-contract-progress">
    <ProgressListView
      v-model:filter-status="filterStatus"
      v-model:keyword="keyword"
      v-model:limit="limit"
      :page-error="pageError"
      :breadcrumb-group="breadcrumbGroup"
      :module-title="moduleTitle"
      :module-subtitle="moduleSubtitle"
      :contract-title="contractTitle"
      :show-summary="showSummary"
      :summary-toggle-label="summaryToggleLabel"
      :summary-toggle-icon="summaryToggleIcon"
      :can-weights="canWeights"
      :can-edit="canEdit"
      :saving="saving"
      :active-contract-id="activeContractId"
      :summary="summary"
      :official-text="officialText"
      :status-options="statusOptions"
      :rows="rows"
      :loading="loading"
      :applied-keyword="appliedKeyword"
      :limit-options="limitOptions"
      :row-range="rowRange"
      :page="page"
      :page-count="pageCount"
      :milestone-pages="milestonePages"
      @toggle-summary="toggleSummary"
      @open-weights="openWeights"
      @open-create="openCreate"
      @apply-filters="applyFilters"
      @reload="loadMilestones"
      @sort="onSort"
      @select="selectMilestone"
      @edit="openEdit"
      @go-page="goPage"
      @limit-change="onLimitChange"
    />
    <ReportDialog
      v-model:visible="showReports"
      :selected="selected"
      :reports="reports"
      :report-loading="reportLoading"
      :report-error="reportError"
      :report-mode="reportMode"
      :can-submit="canSubmit"
      :can-submit-current="canSubmitCurrent"
      :can-verify-current="canVerifyCurrent"
      :report-form="reportForm"
      :verify-form="verifyForm"
      :decision-options="decisionOptions"
      :saving="saving"
      :report-page="reportPage"
      :report-page-count="reportPageCount"
      :report-pages="reportPages"
      :report-total="reportTotal"
      @select-report="selectReport"
      @submit="submitReport"
      @verify="verifyReport"
      @go-page="goReportPage"
    />
    <MilestoneDialog
      v-model:visible="showMilestone"
      :form="milestoneForm"
      :error="milestoneError"
      :saving="saving"
      @save="saveMilestone"
    />
    <WeightDialog
      v-model:visible="showWeights"
      :rows="weightRows"
      :error="weightError"
      :saving="saving"
      @save="saveWeights"
    />
  </div>
</template>
