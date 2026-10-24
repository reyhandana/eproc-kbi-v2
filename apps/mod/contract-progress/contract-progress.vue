<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import RefStatusTag from './components/RefStatusTag.vue';
import { decisionLabel } from './components/progressStatus.js';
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
const { formatUserFacingError, formatDate, formatNumber } = useUtils();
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

/** Tanggal singkat atau strip. */
function tgl(value) {
  if (!value) return '—';
  try {
    return formatDate(value, 'DM3Y');
  } catch {
    return String(value).slice(0, 10);
  }
}

/** Persen tampilan. */
function pct(value) {
  if (value == null || value === '') return '—';
  return `${formatNumber(Number(value), 2)}%`;
}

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

/** Buka laporan satu milestone. */
function selectMilestone(row) {
  selected.value = row;
  selectedReport.value = null;
  reportPage.value = 1;
  resetReportForm();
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
  void loadMilestones();
});
</script>

<template>
  <div class="module-contract-progress">
    <div class="cp-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

      <nav class="cp-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
        <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
        <span>Progres</span>
      </nav>

      <header class="cp-head">
        <div>
          <h1 class="cp-title">{{ moduleTitle }}</h1>
          <p class="cp-sub">
            {{ contractTitle || moduleSubtitle }}
          </p>
        </div>
        <div class="cp-actions">
          <Button
            :icon="summaryToggleIcon"
            :aria-label="summaryToggleLabel"
            severity="secondary"
            outlined
            size="small"
            @click="toggleSummary"
          />
          <Button
            v-if="canWeights"
            label="Simpan bobot"
            icon="pi pi-percentage"
            severity="secondary"
            outlined
            size="small"
            :disabled="saving || !activeContractId"
            @click="openWeights"
          />
          <Button
            v-if="canEdit"
            label="Tambah milestone"
            icon="pi pi-plus"
            size="small"
            :disabled="!activeContractId"
            @click="openCreate"
          />
        </div>
      </header>

      <section v-if="showSummary" class="cp-summary" aria-label="Ringkasan progres">
        <article class="cp-stat">
          <span class="cp-stat-icon cp-stat-icon--info"><i class="pi pi-flag" aria-hidden="true"></i></span>
          <div>
            <div class="cp-stat-label">Milestone</div>
            <div class="cp-stat-value">{{ summary.milestone_total ?? 0 }}</div>
          </div>
        </article>
        <article class="cp-stat">
          <span class="cp-stat-icon cp-stat-icon--warn"><i class="pi pi-clock" aria-hidden="true"></i></span>
          <div>
            <div class="cp-stat-label">Menunggu verifikasi</div>
            <div class="cp-stat-value">{{ summary.awaiting_verification ?? 0 }}</div>
          </div>
        </article>
        <article class="cp-stat">
          <span class="cp-stat-icon cp-stat-icon--danger"><i class="pi pi-exclamation-triangle" aria-hidden="true"></i></span>
          <div>
            <div class="cp-stat-label">Perlu revisi</div>
            <div class="cp-stat-value">{{ summary.revision_required ?? 0 }}</div>
          </div>
        </article>
        <article class="cp-stat">
          <span class="cp-stat-icon cp-stat-icon--ok"><i class="pi pi-check" aria-hidden="true"></i></span>
          <div>
            <div class="cp-stat-label">Progres resmi</div>
            <div class="cp-stat-value">{{ officialText }}</div>
          </div>
        </article>
      </section>

      <Message v-if="summary.weights_ok === false" severity="warn" :closable="false">
        Total bobot milestone yang aktif harus 100% sebelum laporan dapat diajukan.
      </Message>

      <section class="cp-card">
        <div class="cp-filters">
          <div class="cp-field">
            <label for="cp-status">Status</label>
            <Select
              id="cp-status"
              v-model="filterStatus"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              show-clear
              placeholder="Semua status"
              size="small"
              @change="applyFilters"
            />
          </div>
          <div class="cp-field cp-grow">
            <label for="cp-keyword">Cari</label>
            <IconField>
              <InputIcon class="pi pi-search" />
              <InputText
                id="cp-keyword"
                v-model="keyword"
                size="small"
                class="w-full"
                placeholder="Judul milestone atau nomor kontrak"
                @keyup.enter="applyFilters"
              />
            </IconField>
          </div>
          <Button icon="pi pi-search" label="Cari" size="small" @click="applyFilters" />
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang" @click="loadMilestones" />
        </div>
      </section>

      <section class="cp-card">
        <div class="cp-table-scroll">
          <DataTable
            :value="rows"
            lazy
            removable-sort
            :loading="loading"
            data-key="contract_milestone_id"
            size="small"
            @sort="onSort"
          >
            <Column field="contract_milestone_judul" header="Milestone" sortable style="min-width: 16rem">
              <template #body="{ data }">
                <button type="button" class="cp-link" @click="selectMilestone(data)">
                  <AppHighlightText :text="data.contract_milestone_judul" :keyword="appliedKeyword" />
                </button>
                <div v-if="data.contract_milestone_deliverable" class="cp-subline">{{ data.contract_milestone_deliverable }}</div>
                <div class="cp-subline">{{ data.contract_nomor || '—' }}<span v-if="data.contract_title"> · {{ data.contract_title }}</span></div>
              </template>
            </Column>
            <Column field="contract_milestone_bobot" header="Bobot" sortable style="width: 6rem">
              <template #body="{ data }">{{ pct(data.contract_milestone_bobot) }}</template>
            </Column>
            <Column header="Terverifikasi" style="width: 8rem">
              <template #body="{ data }">{{ pct(data.verified_percent) }}</template>
            </Column>
            <Column field="contract_milestone_jatuh_tempo" header="Jatuh tempo" sortable style="width: 8rem">
              <template #body="{ data }">{{ tgl(data.contract_milestone_jatuh_tempo) }}</template>
            </Column>
            <Column field="contract_milestone_status" header="Status" sortable style="width: 11rem">
              <template #body="{ data }">
                <RefStatusTag :status="data.contract_milestone_status" />
              </template>
            </Column>
            <Column header="Aksi" style="width: 4rem">
              <template #body="{ data }">
                <Button
                  v-if="canEdit"
                  icon="pi pi-pencil"
                  severity="secondary"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah milestone"
                  @click="openEdit(data)"
                />
              </template>
            </Column>
            <template #empty>
              <p class="cp-muted">Belum ada milestone pada filter ini.</p>
            </template>
          </DataTable>
        </div>
        <footer class="cp-pager">
          <div class="cp-pager-side">
            <span>Baris per halaman</span>
            <Select v-model="limit" :options="limitOptions" size="small" aria-label="Baris per halaman" @change="onLimitChange" />
            <span class="cp-muted">{{ rowRange }}</span>
          </div>
          <div class="cp-pager-side">
            <button type="button" class="cp-page-btn" aria-label="Halaman sebelumnya" :disabled="page <= 1" @click="goPage(page - 1)">
              <i class="pi pi-angle-left" aria-hidden="true"></i>
            </button>
            <button
              v-for="n in milestonePages"
              :key="n"
              type="button"
              class="cp-page-btn"
              :class="{ 'cp-page-btn--on': n === page }"
              @click="goPage(n)"
            >{{ n }}</button>
            <button type="button" class="cp-page-btn" aria-label="Halaman berikutnya" :disabled="page >= pageCount" @click="goPage(page + 1)">
              <i class="pi pi-angle-right" aria-hidden="true"></i>
            </button>
          </div>
        </footer>
      </section>

      <section v-if="selected" class="cp-card">
        <h2>{{ selected.contract_milestone_judul }}</h2>
        <p class="cp-muted">Progres resmi milestone ini {{ pct(selected.verified_percent) }}. Yang dihitung hanya laporan yang sudah disahkan.</p>
        <Message v-if="reportError" severity="error" :closable="false">{{ reportError }}</Message>
        <div class="cp-split">
          <div>
            <div class="cp-table-scroll">
              <DataTable :value="reports" :loading="reportLoading" data-key="progress_report_id" size="small">
                <Column field="progress_report_nomor" header="Laporan" style="min-width: 10rem">
                  <template #body="{ data }">
                    <button type="button" class="cp-link" @click="selectReport(data)">{{ data.progress_report_nomor || 'Tanpa nomor' }}</button>
                    <div class="cp-subline">Versi {{ data.progress_report_versi || 1 }} · {{ tgl(data.progress_report_periode) }}</div>
                  </template>
                </Column>
                <Column header="Klaim" style="width: 6rem">
                  <template #body="{ data }">{{ pct(data.progress_report_klaim) }}</template>
                </Column>
                <Column header="Disahkan" style="width: 6rem">
                  <template #body="{ data }">{{ data.progress_report_status === 'approved' ? pct(data.progress_verification_progres) : '—' }}</template>
                </Column>
                <Column header="Status" style="width: 10rem">
                  <template #body="{ data }">
                    <RefStatusTag kind="report" :status="data.progress_report_status" />
                    <div v-if="data.progress_verification_keputusan" class="cp-subline">{{ decisionLabel(data.progress_verification_keputusan) }}</div>
                  </template>
                </Column>
                <template #empty>
                  <p class="cp-muted">Belum ada laporan pada milestone ini.</p>
                </template>
              </DataTable>
            </div>
            <footer v-if="reportPageCount > 1" class="cp-pager">
              <span class="cp-muted">{{ reportTotal }} laporan</span>
              <div class="cp-pager-side">
                <button type="button" class="cp-page-btn" aria-label="Halaman laporan sebelumnya" :disabled="reportPage <= 1" @click="goReportPage(reportPage - 1)">
                  <i class="pi pi-angle-left" aria-hidden="true"></i>
                </button>
                <button
                  v-for="n in reportPages"
                  :key="'r' + n"
                  type="button"
                  class="cp-page-btn"
                  :class="{ 'cp-page-btn--on': n === reportPage }"
                  @click="goReportPage(n)"
                >{{ n }}</button>
                <button type="button" class="cp-page-btn" aria-label="Halaman laporan berikutnya" :disabled="reportPage >= reportPageCount" @click="goReportPage(reportPage + 1)">
                  <i class="pi pi-angle-right" aria-hidden="true"></i>
                </button>
              </div>
            </footer>
          </div>

          <div class="cp-form">
            <h2 style="margin-bottom: 0">{{ reportMode === 'new_version' ? 'Ajukan versi baru' : 'Ajukan laporan' }}</h2>
            <p v-if="!canSubmit" class="cp-muted">Anda dapat melihat laporan. Pengajuan dilakukan oleh penyedia atau penanggung jawab kontrak.</p>
            <template v-else>
              <div class="cp-field">
                <label for="cp-periode">Periode <span class="cp-req">*</span></label>
                <DatePicker id="cp-periode" v-model="reportForm.periode" date-format="dd MM yy" show-icon size="small" class="w-full" />
              </div>
              <div class="cp-field">
                <label for="cp-klaim">Persentase periode ini <span class="cp-req">*</span></label>
                <InputNumber id="cp-klaim" v-model="reportForm.klaim" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
              </div>
              <div class="cp-field">
                <label for="cp-volume">Volume</label>
                <InputNumber id="cp-volume" v-model="reportForm.volume" :min="0" :max-fraction-digits="4" size="small" class="w-full" />
              </div>
              <div class="cp-field">
                <label for="cp-uraian">Uraian <span class="cp-req">*</span></label>
                <Textarea id="cp-uraian" v-model="reportForm.uraian" rows="4" auto-resize maxlength="4000" />
                <span class="cp-muted">{{ String(reportForm.uraian || '').length }}/4000</span>
              </div>
              <div class="cp-field">
                <label for="cp-bukti">Tautan bukti</label>
                <InputText id="cp-bukti" v-model="reportForm.bukti_url" size="small" class="w-full" />
              </div>
              <Button
                :label="reportMode === 'new_version' ? 'Ajukan versi baru' : 'Ajukan laporan'"
                icon="pi pi-send"
                size="small"
                :disabled="!canSubmitCurrent || saving"
                :loading="saving"
                @click="submitReport"
              />
            </template>

            <template v-if="canVerifyCurrent">
              <h2 style="margin: 0.5rem 0 0">Verifikasi</h2>
              <div class="cp-field">
                <label for="cp-decision">Keputusan <span class="cp-req">*</span></label>
                <Select id="cp-decision" v-model="verifyForm.decision" :options="decisionOptions" option-label="label" option-value="value" placeholder="Pilih keputusan" size="small" class="w-full" />
              </div>
              <div v-if="verifyForm.decision === 'accepted' || verifyForm.decision === 'partial'" class="cp-field">
                <label for="cp-approved">Progres yang disahkan <span v-if="verifyForm.decision === 'partial'" class="cp-req">*</span></label>
                <InputNumber id="cp-approved" v-model="verifyForm.approved_progress" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
              </div>
              <div class="cp-field">
                <label for="cp-catatan">Catatan</label>
                <Textarea id="cp-catatan" v-model="verifyForm.catatan" rows="3" auto-resize maxlength="2000" />
              </div>
              <Button label="Simpan verifikasi" icon="pi pi-check" size="small" :loading="saving" @click="verifyReport" />
            </template>
          </div>
        </div>
      </section>
    </div>

    <AppModalDialog
      v-model:visible="showMilestone"
      variant="primary"
      icon="pi pi-flag"
      :title="milestoneForm.contract_milestone_id ? 'Ubah milestone' : 'Tambah milestone'"
      subtitle="Bobot satu per satu. Jumlah 100% disimpan lewat susunan bobot."
      width="min(42rem, 96vw)"
      dialog-class="cp-dialog"
    >
      <Message v-if="milestoneError" severity="error" :closable="false">{{ milestoneError }}</Message>
      <div class="cp-form">
        <div class="cp-grid">
          <div class="cp-field cp-span">
            <label for="cp-judul">Judul <span class="cp-req">*</span></label>
            <InputText id="cp-judul" v-model="milestoneForm.judul" size="small" class="w-full" maxlength="255" />
          </div>
          <div class="cp-field">
            <label for="cp-bobot">Bobot <span class="cp-req">*</span></label>
            <InputNumber id="cp-bobot" v-model="milestoneForm.bobot" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-urutan">Urutan</label>
            <InputNumber id="cp-urutan" v-model="milestoneForm.urutan" :min="0" :max="9999" :max-fraction-digits="0" size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-mulai">Mulai</label>
            <DatePicker id="cp-mulai" v-model="milestoneForm.mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-selesai">Selesai</label>
            <DatePicker id="cp-selesai" v-model="milestoneForm.selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-tempo">Jatuh tempo</label>
            <DatePicker id="cp-tempo" v-model="milestoneForm.jatuh_tempo" date-format="dd MM yy" show-icon size="small" class="w-full" />
          </div>
          <div class="cp-field">
            <label for="cp-pic">Penanggung jawab</label>
            <InputText id="cp-pic" v-model="milestoneForm.pic_user_id" size="small" class="w-full" maxlength="50" />
          </div>
          <div class="cp-field cp-span">
            <label for="cp-deliver">Hasil yang diharapkan</label>
            <Textarea id="cp-deliver" v-model="milestoneForm.deliverable" rows="3" auto-resize maxlength="4000" />
          </div>
          <div class="cp-field cp-span">
            <div class="flex align-items-center gap-2">
              <Checkbox v-model="milestoneForm.aktif" binary input-id="cp-aktif" />
              <label for="cp-aktif">Milestone aktif (dihitung dalam bobot)</label>
            </div>
          </div>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showMilestone = false" />
        <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="saveMilestone" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showWeights"
      variant="primary"
      icon="pi pi-percentage"
      title="Susunan bobot"
      subtitle="Milestone aktif harus berjumlah 100%."
      width="min(36rem, 96vw)"
      dialog-class="cp-dialog"
    >
      <Message v-if="weightError" severity="error" :closable="false">{{ weightError }}</Message>
      <div class="cp-form">
        <div v-for="row in weightRows" :key="row.contract_milestone_id" class="cp-field">
          <label>{{ row.judul }} <span v-if="!row.active" class="cp-muted">(nonaktif)</span></label>
          <InputNumber v-model="row.bobot" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
        </div>
        <p v-if="!weightRows.length" class="cp-muted">Belum ada milestone pada kontrak ini.</p>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined size="small" @click="showWeights = false" />
        <Button label="Simpan bobot" icon="pi pi-check" size="small" :loading="saving" :disabled="!weightRows.length" @click="saveWeights" />
      </template>
    </AppModalDialog>
  </div>
</template>
