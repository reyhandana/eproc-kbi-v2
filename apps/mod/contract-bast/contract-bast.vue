<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useContractBastView } from '@/composables/useContractBastView';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import BastSubmitDialog from './components/BastSubmitDialog.vue';
import FindingDialog from './components/FindingDialog.vue';
import HandoverDialog from './components/HandoverDialog.vue';
import InspectDialog from './components/InspectDialog.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import { bastJenisLabel, handoverStatusLabel } from '../_shared/eprocBastHelpers.ts';
import './contract-bast.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-bast';

// Dispatcher API + RBAC + toast + konfirmasi
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { formatUserFacingError, formatDate } = useUtils();
const { openContractBastView } = useContractBastView(MODULE_ID);

/** Konteks pembuka tab (contract_id / paket_id dari tahap paket). */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat daftar. */
const loading = ref(false);
/** Sedang menyimpan keputusan atau pengajuan. */
const saving = ref(false);
/** Baris daftar BAST. */
const rows = ref([]);
/** Total baris sesuai filter. */
const total = ref(0);
/** Halaman saat ini (1-based). */
const page = ref(1);
/** Jumlah baris per halaman. */
const limit = ref(25);
/** Kata kunci yang diketik. */
const keyword = ref('');
/** Kata kunci yang sudah dipakai query. */
const appliedKeyword = ref('');
/** Filter status; kosong = semua. */
const filterStatus = ref('');
/** Filter jenis; default pelaksanaan; kosong = semua. */
const filterJenis = ref('execution');
/** Filter kontrak dari isian atau payload tab. */
const filterContractId = ref('');
/** Judul kontrak dari payload tab. */
const contractTitle = ref('');
/** Filter paket bila dibuka dari tahap. */
const filterPaketId = ref('');
/** BAST yang sedang dipilih untuk dialog. */
const selected = ref(null);
/** Tab aktif: bast, handover, inspect, finding. */
const tab = ref('bast');
/** Daftar permohonan serah terima. */
const handoverRows = ref([]);
/** Total permohonan sesuai filter. */
const handoverTotal = ref(0);
/** Permohonan yang sedang dibuka. */
const selectedHandover = ref(null);
/** Sedang memuat serah terima. */
const handoverLoading = ref(false);
/** Daftar temuan. */
const findingRows = ref([]);
/** Total temuan sesuai filter. */
const findingTotal = ref(0);
/** Sedang memuat temuan. */
const findingLoading = ref(false);
/** Dialog ajukan BAST. */
const showSubmit = ref(false);
/** Dialog ajukan serah terima. */
const showHandover = ref(false);
/** Dialog pemeriksaan. */
const showInspect = ref(false);
/** Dialog temuan. */
const showFinding = ref(false);

/** Form ajukan / ajukan ulang. */
const form = reactive({
  contract_id: '',
  bast_jenis: 'execution',
  bast_lingkup: null,
  bast_nomor: '',
  bast_dokumen_url: '',
  bast_pemeriksa_user_id: '',
  handover_request_id: '',
  note: '',
});

/** Form ajukan serah terima. */
const handoverForm = reactive({
  tipe: 'final',
  jadwal: '',
});

/** Baris lingkup yang ikut diajukan. */
const handoverItems = ref([]);

/** Form hasil pemeriksaan. */
const inspectForm = reactive({
  jadwal: '',
  hasil: 'accepted',
  catatan: '',
});

/** Form temuan / punch list. */
const findingForm = reactive({
  inspection_finding_id: '',
  handover_inspection_id: '',
  uraian: '',
  tingkat: 'major',
  status: 'open',
  jatuh_tempo: '',
});

/** Pilihan status filter (placeholder = semua). */
const statusOptions = [
  { label: 'Draf', value: 'draft' },
  { label: 'Diajukan', value: 'submitted' },
  { label: 'Menunggu pengesahan', value: 'awaiting_approval' },
  { label: 'Disetujui', value: 'approved' },
  { label: 'Ditolak', value: 'rejected' },
  { label: 'Dibatalkan', value: 'voided' },
];

/** Pilihan jenis filter dan form. */
const jenisOptions = [
  { label: 'Pelaksanaan', value: 'execution' },
  { label: 'Penutupan', value: 'closure' },
];

/** Pilihan jenis pada filter (placeholder = semua). */
const jenisFilterOptions = [
  { label: 'Pelaksanaan', value: 'execution' },
  { label: 'Penutupan', value: 'closure' },
];

/** Opsi baris per halaman. */
const limitOptions = [
  { label: '10', value: 10 },
  { label: '20', value: 20 },
  { label: '25', value: 25 },
  { label: '50', value: 50 },
];

/** Pilihan lingkup serah terima. */
const lingkupOptions = [
  { label: 'Tidak diisi', value: null },
  { label: 'Parsial', value: 'partial' },
  { label: 'Final', value: 'final' },
  { label: 'Milestone', value: 'milestone' },
  { label: 'PHO', value: 'pho' },
  { label: 'FHO', value: 'fho' },
];

/** Pilihan jenis serah terima. */
const handoverTipeOptions = [
  { label: 'Parsial', value: 'partial' },
  { label: 'Milestone', value: 'milestone' },
  { label: 'Final', value: 'final' },
  { label: 'PHO', value: 'pho' },
  { label: 'FHO', value: 'fho' },
];

/** Pilihan hasil inspeksi. */
const hasilOptions = [
  { label: 'Diterima', value: 'accepted' },
  { label: 'Perlu perbaikan', value: 'rectification_required' },
  { label: 'Ditolak', value: 'rejected' },
];

/** Pilihan tingkat temuan. */
const tingkatOptions = [
  { label: 'Ringan', value: 'minor' },
  { label: 'Mayor', value: 'major' },
  { label: 'Menghalangi', value: 'blocker' },
];

/** Pilihan status temuan. */
const findingStatusOptions = [
  { label: 'Terbuka', value: 'open' },
  { label: 'Selesai', value: 'resolved' },
  { label: 'Pengecualian', value: 'waived' },
];

/** Jumlah halaman daftar BAST. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));

/** Rentang baris yang tampil. */
const rowRange = computed(() => {
  if (!total.value) return '0 dari 0';
  const from = (page.value - 1) * limit.value + 1;
  const to = Math.min(page.value * limit.value, total.value);
  return `${from}–${to} dari ${total.value}`;
});

/** Jendela nomor halaman (maks. 5). */
const pageButtons = computed(() => {
  const count = pageCount.value;
  const current = page.value;
  let start = Math.max(1, current - 2);
  const end = Math.min(count, start + 4);
  start = Math.max(1, end - 4);
  const out = [];
  for (let n = start; n <= end; n += 1) out.push(n);
  return out;
});

/** Dokumen yang sudah disahkan tidak diubah. */
const bastLocked = computed(() => {
  const row = selected.value;
  if (!row) return false;
  return row.bast_terkunci === true || row.bast_status === 'approved' || row.bast_status === 'voided';
});

/** Boleh mengajukan baris terpilih atau kontrak baru. */
const canSubmitUi = computed(() => {
  if (!can('bast_submit') || bastLocked.value) return false;
  const st = selected.value?.bast_status;
  if (!st) return true;
  return st === 'draft' || st === 'rejected';
});

/** Status serah terima yang sedang dibuka. */
const handoverStatus = computed(() => selectedHandover.value?.handover_request_status ?? '');

/** Inspeksi pada serah terima yang sedang dibuka. */
const handoverInspections = computed(() => selectedHandover.value?.inspections ?? []);

/** Pemeriksaan yang bisa dipilih saat mencatat temuan. */
const inspectionOptions = computed(() => handoverInspections.value.map((row) => ({
  label: row.handover_inspection_hasil
    ? `${handoverStatusLabel(row.handover_inspection_hasil)} · ${dt(row.handover_inspection_pada)}`
    : `Sedang diperiksa · ${dt(row.handover_inspection_pada)}`,
  value: row.handover_inspection_id,
})));

/** Boleh mencatat temuan pada status pemeriksaan atau perbaikan. */
const canEditFindingUi = computed(() => {
  return handoverStatus.value === 'scheduled'
    || handoverStatus.value === 'inspecting'
    || handoverStatus.value === 'rectification_required';
});

// ============================================================
// METHODS
// ============================================================
/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Format tanggal singkat. */
function dt(val) {
  if (!val) return '—';
  try {
    return formatDate(val, 'DM3Y');
  } catch {
    return String(val);
  }
}

/** Salin konteks tab (kontrak / paket) ke filter. */
function applyPayload(payload) {
  const contractId = String(payload?.contract_id ?? '').trim();
  const paketId = String(payload?.paket_id ?? '').trim();
  contractTitle.value = String(payload?.title ?? payload?.contract_title ?? '').trim();
  if (contractId) {
    filterContractId.value = contractId;
    form.contract_id = contractId;
  }
  if (paketId) {
    filterPaketId.value = paketId;
  }
}

/** Isi form dari baris terpilih. */
function hydrateForm(row) {
  form.contract_id = row?.contract_id ?? form.contract_id;
  form.bast_jenis = row?.bast_jenis || 'execution';
  form.bast_lingkup = row?.bast_lingkup || null;
  form.bast_nomor = row?.bast_nomor ?? '';
  form.bast_dokumen_url = row?.bast_dokumen_url ?? '';
  form.bast_pemeriksa_user_id = row?.bast_pemeriksa_user_id ?? '';
  form.handover_request_id = row?.handover_request_id ?? '';
  form.note = '';
}

/** Muat daftar sesuai filter aktif. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'list', {
      page: page.value,
      limit: limit.value,
      keyword: appliedKeyword.value || undefined,
      bast_status: filterStatus.value || undefined,
      bast_jenis: filterJenis.value || undefined,
      contract_id: filterContractId.value.trim() || undefined,
      paket_id: filterPaketId.value.trim() || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Muat detail satu BAST. */
async function loadDetail(bastId) {
  if (!bastId || !can('bast_get')) return;
  try {
    const res = await module(MODULE_ID, 'bast', 'get', { bast_id: bastId });
    const row = res.result?.result ?? res.result;
    selected.value = row && typeof row === 'object' ? row : null;
    hydrateForm(selected.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Buka profil BAST. Pengajuan tetap lewat dialog. */
function selectRow(row) {
  selected.value = row;
  openContractBastView(row);
}

/** Buka dialog ajukan baru atau ulang dari baris draf/ditolak. */
function openSubmit(row) {
  pageError.value = '';
  if (row) {
    selected.value = row;
    hydrateForm(row);
  } else {
    startNew();
  }
  showSubmit.value = true;
}

/** Buka dialog serah terima. */
function openHandoverDialog() {
  pageError.value = '';
  showHandover.value = true;
}

/** Muat berkas lalu buka dialog pemeriksaan. */
async function openInspectDialog(row) {
  pageError.value = '';
  await openHandover(row);
  showInspect.value = true;
}

/** Buka dialog temuan baru atau dari baris. */
function openFindingDialog(row) {
  pageError.value = '';
  if (row) editFinding(row);
  else resetFindingForm();
  showFinding.value = true;
}

/** Terapkan filter dari awal halaman. */
function onSearch() {
  page.value = 1;
  appliedKeyword.value = keyword.value.trim();
  if (tab.value === 'handover' || tab.value === 'inspect') {
    loadHandovers();
    return;
  }
  if (tab.value === 'finding') {
    loadHandovers();
    loadFindings();
    return;
  }
  loadList();
}

/** Pindah halaman daftar BAST. */
function goPage(n) {
  const next = Math.min(pageCount.value, Math.max(1, n));
  if (next === page.value) return;
  page.value = next;
  loadList();
}

/** Ubah baris per halaman lalu muat ulang dari halaman 1. */
function onLimitChange() {
  page.value = 1;
  loadList();
}

/** Sorot baris yang sedang dibuka. */
function rowClass(row) {
  return row.bast_id === selected.value?.bast_id ? 'cb-row-selected' : '';
}

/** Ajukan BAST baru atau ulang. */
async function submitBast() {
  if (!canSubmitUi.value) return;
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'submit', {
      contract_id: form.contract_id.trim(),
      bast_id: selected.value?.bast_id,
      bast_jenis: form.bast_jenis,
      bast_lingkup: form.bast_lingkup || undefined,
      bast_nomor: form.bast_nomor || undefined,
      bast_dokumen_url: form.bast_dokumen_url,
      bast_pemeriksa_user_id: form.bast_pemeriksa_user_id || undefined,
      handover_request_id: form.handover_request_id || undefined,
    });
    toast.success(res.message || 'BAST diajukan');
    showSubmit.value = false;
    const bastId = res.result?.bast_id ?? res.result?.result?.bast_id;
    await loadList();
    if (bastId) await loadDetail(bastId);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Kosongkan pilihan agar pengajuan baru tidak menimpa baris yang sudah diputuskan. */
function startNew() {
  const contractId = form.contract_id;
  selected.value = null;
  form.contract_id = contractId || filterContractId.value;
  form.bast_jenis = filterJenis.value || 'execution';
  form.bast_lingkup = null;
  form.bast_nomor = '';
  form.bast_dokumen_url = '';
  form.bast_pemeriksa_user_id = '';
  form.handover_request_id = '';
  form.note = '';
}

/** Satu objek dari result, termasuk bungkus lawas. */
function unwrapOne(data) {
  if (data && typeof data === 'object' && !Array.isArray(data) && data.result && !data.handover_request_id && !data.bast_id) {
    return data.result;
  }
  return data;
}

/** Muat daftar permohonan serah terima untuk kontrak yang sedang difilter. */
async function loadHandovers() {
  handoverLoading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'list', {
      daftar: 'handover',
      page: 1,
      limit: 50,
      contract_id: filterContractId.value.trim() || undefined,
    });
    handoverRows.value = unwrapList(res.result);
    handoverTotal.value = Number(res.total ?? handoverRows.value.length);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    handoverRows.value = [];
    handoverTotal.value = 0;
  } finally {
    handoverLoading.value = false;
  }
}

/** Muat berkas satu serah terima (item, inspeksi, temuan). */
async function openHandover(row) {
  if (!row?.handover_request_id) return;
  selectedHandover.value = row;
  try {
    const res = await module(MODULE_ID, 'bast', 'list', {
      daftar: 'handover',
      detail: true,
      handover_request_id: row.handover_request_id,
    });
    const detail = unwrapOne(res.result);
    if (detail && typeof detail === 'object') {
      selectedHandover.value = detail;
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat daftar temuan. */
async function loadFindings() {
  findingLoading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'bast', 'list', {
      daftar: 'finding',
      page: 1,
      limit: 50,
      contract_id: filterContractId.value.trim() || undefined,
      handover_request_id: selectedHandover.value?.handover_request_id || undefined,
    });
    findingRows.value = unwrapList(res.result);
    findingTotal.value = Number(res.total ?? findingRows.value.length);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    findingRows.value = [];
    findingTotal.value = 0;
  } finally {
    findingLoading.value = false;
  }
}

/** Tambah baris lingkup kosong pada form serah terima. */
function addHandoverItem() {
  handoverItems.value.push({ contract_item_id: '', contract_milestone_id: '', qty_minta: '' });
}

/** Hapus baris lingkup sebelum diajukan. */
function removeHandoverItem(index) {
  handoverItems.value.splice(index, 1);
}

/** Ajukan permohonan serah terima. */
async function submitHandover() {
  if (!can('handover_submit')) return;
  const contractId = (filterContractId.value || form.contract_id).trim();
  if (!contractId) {
    pageError.value = 'Isi ID kontrak sebelum mengajukan serah terima.';
    return;
  }
  saving.value = true;
  pageError.value = '';
  try {
    const items = handoverItems.value
      .map((item) => ({
        contract_item_id: item.contract_item_id.trim() || undefined,
        contract_milestone_id: item.contract_milestone_id.trim() || undefined,
        qty_minta: item.qty_minta === '' ? undefined : item.qty_minta,
      }))
      .filter((item) => item.contract_item_id || item.contract_milestone_id || item.qty_minta != null);
    const res = await module(MODULE_ID, 'handover', 'submit', {
      contract_id: contractId,
      handover_request_tipe: handoverForm.tipe,
      jadwal: handoverForm.jadwal || undefined,
      items,
    });
    toast.success(res.message || 'Permohonan diajukan');
    showHandover.value = false;
    handoverItems.value = [];
    await loadHandovers();
    const id = res.result?.handover_request_id ?? res.result?.result?.handover_request_id;
    const created = handoverRows.value.find((row) => row.handover_request_id === id);
    if (created) await openHandover(created);
    else if (id) await openHandover({ handover_request_id: id });
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Kirim satu langkah pemeriksaan: jadwal, mulai, atau hasil. */
async function inspectHandover(step) {
  if (!can('handover_inspect') || !selectedHandover.value?.handover_request_id) return;
  saving.value = true;
  pageError.value = '';
  try {
    const payload = {
      handover_request_id: selectedHandover.value.handover_request_id,
      step,
    };
    if (step === 'schedule') payload.jadwal = inspectForm.jadwal;
    if (step === 'outcome') {
      payload.hasil = inspectForm.hasil;
      payload.catatan = inspectForm.catatan || undefined;
    }
    const res = await module(MODULE_ID, 'handover', 'inspect', payload);
    toast.success(res.message || 'Pemeriksaan dicatat');
    await Promise.all([
      loadHandovers(),
      openHandover({ handover_request_id: selectedHandover.value.handover_request_id }),
    ]);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Isi form temuan dari baris tabel. */
function editFinding(row) {
  findingForm.inspection_finding_id = row.inspection_finding_id ?? '';
  findingForm.handover_inspection_id = row.handover_inspection_id ?? '';
  findingForm.uraian = row.inspection_finding_uraian ?? '';
  findingForm.tingkat = row.inspection_finding_tingkat || 'major';
  findingForm.status = row.inspection_finding_status || 'open';
  findingForm.jatuh_tempo = row.inspection_finding_jatuh_tempo
    ? String(row.inspection_finding_jatuh_tempo).slice(0, 10)
    : '';
}

/** Kosongkan form agar temuan baru tidak menimpa yang lama. */
function resetFindingForm() {
  findingForm.inspection_finding_id = '';
  findingForm.handover_inspection_id = handoverInspections.value[0]?.handover_inspection_id ?? '';
  findingForm.uraian = '';
  findingForm.tingkat = 'major';
  findingForm.status = 'open';
  findingForm.jatuh_tempo = '';
}

/** Simpan temuan baru atau pembaruan. */
async function saveFinding() {
  if (!can('finding_upsert')) return;
  saving.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'finding', 'upsert', {
      inspection_finding_id: findingForm.inspection_finding_id || undefined,
      handover_inspection_id: findingForm.handover_inspection_id || undefined,
      uraian: findingForm.uraian,
      tingkat: findingForm.tingkat,
      status: findingForm.status,
      jatuh_tempo: findingForm.jatuh_tempo || undefined,
    });
    toast.success(res.message || 'Temuan disimpan');
    showFinding.value = false;
    resetFindingForm();
    await loadFindings();
    if (selectedHandover.value?.handover_request_id) {
      await openHandover({ handover_request_id: selectedHandover.value.handover_request_id });
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Pindah ke tab BAST dengan rujukan serah terima yang sudah diterima. */
function issueBastFromHandover() {
  const row = selectedHandover.value;
  if (!row || row.handover_request_status !== 'accepted') return;
  selected.value = null;
  form.contract_id = row.contract_id || filterContractId.value;
  filterContractId.value = form.contract_id;
  form.bast_jenis = 'execution';
  form.bast_lingkup = lingkupOptions.some((opt) => opt.value === row.handover_request_tipe)
    ? row.handover_request_tipe
    : null;
  form.handover_request_id = row.handover_request_id;
  form.bast_nomor = '';
  form.bast_dokumen_url = '';
  form.bast_pemeriksa_user_id = '';
  form.note = '';
  tab.value = 'bast';
  showInspect.value = false;
  showSubmit.value = true;
}

/** Sorot permohonan yang sedang dibuka. */
function handoverRowClass(row) {
  return row.handover_request_id === selectedHandover.value?.handover_request_id ? 'cb-row-selected' : '';
}

/** Muat ulang halaman. */
function boot() {
  applyPayload(props.payload);
  loadList();
}

watch(tab, (value) => {
  if (value === 'handover' || value === 'inspect') loadHandovers();
  if (value === 'finding') {
    loadHandovers();
    loadFindings();
  }
});

onMounted(boot);
</script>

<template>
  <div class="module-contract-bast">
    <div class="cb-page">
      <AppPageAlert v-if="pageError && !showSubmit && !showHandover && !showInspect && !showFinding">
        {{ pageError }}
      </AppPageAlert>

      <nav class="cb-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <span>Contract Management</span>
        <i class="pi pi-angle-right" aria-hidden="true"></i>
        <strong>BAST</strong>
      </nav>

      <header class="cb-head">
        <div>
          <h1 class="cb-title">Berita Acara Serah Terima</h1>
          <p class="cb-sub">
            {{ contractTitle || 'Pemeriksaan, temuan, dan BAST. Daftar awal menampilkan pelaksanaan.' }}
          </p>
        </div>
        <div class="cb-actions">
          <Button
            v-if="can('bast_submit') && tab === 'bast'"
            label="Ajukan BAST"
            icon="pi pi-plus"
            size="small"
            @click="openSubmit(null)"
          />
          <Button
            v-if="can('handover_submit') && tab === 'handover'"
            label="Ajukan serah terima"
            icon="pi pi-plus"
            size="small"
            @click="openHandoverDialog"
          />
          <Button
            v-if="can('finding_upsert') && tab === 'finding'"
            label="Temuan baru"
            icon="pi pi-plus"
            size="small"
            :disabled="!canEditFindingUi"
            @click="openFindingDialog(null)"
          />
        </div>
      </header>

      <section class="cb-card">
        <div class="cb-filters">
          <div class="cb-field">
            <label for="cb-contract-filter">ID kontrak</label>
            <InputText
              id="cb-contract-filter"
              v-model="filterContractId"
              size="small"
              class="w-full"
              placeholder="Opsional"
              @keyup.enter="onSearch"
            />
          </div>
          <div class="cb-field">
            <label for="cb-status">Status</label>
            <Select
              id="cb-status"
              v-model="filterStatus"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua status"
              show-clear
              size="small"
              class="w-full"
              @update:model-value="onSearch"
            />
          </div>
          <div class="cb-field">
            <label for="cb-jenis">Jenis</label>
            <Select
              id="cb-jenis"
              v-model="filterJenis"
              :options="jenisFilterOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua jenis"
              show-clear
              size="small"
              class="w-full"
              @update:model-value="onSearch"
            />
          </div>
          <div class="cb-field cb-grow">
            <label for="cb-keyword">Cari</label>
            <IconField>
              <InputIcon class="pi pi-search" />
              <InputText
                id="cb-keyword"
                v-model="keyword"
                size="small"
                class="w-full"
                placeholder="Nomor / vendor / paket"
                @keyup.enter="onSearch"
              />
            </IconField>
          </div>
          <Button
            v-if="keyword"
            icon="pi pi-times"
            severity="secondary"
            text
            size="small"
            aria-label="Hapus kata kunci"
            @click="keyword = ''; onSearch()"
          />
          <Button icon="pi pi-search" label="Cari" size="small" @click="onSearch" />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang"
            :loading="loading"
            @click="boot"
          />
        </div>
      </section>

      <section class="cb-card">
        <Tabs v-model:value="tab">
          <TabList>
            <Tab value="bast"><span class="cb-tab"><i class="pi pi-file" aria-hidden="true"></i>BAST</span></Tab>
            <Tab value="handover"><span class="cb-tab"><i class="pi pi-send" aria-hidden="true"></i>Serah terima</span></Tab>
            <Tab value="inspect"><span class="cb-tab"><i class="pi pi-search" aria-hidden="true"></i>Inspeksi</span></Tab>
            <Tab value="finding"><span class="cb-tab"><i class="pi pi-list" aria-hidden="true"></i>Temuan</span></Tab>
          </TabList>
          <TabPanels>
            <TabPanel value="bast">
              <div class="cb-tab-body">
                <div class="cb-table-scroll">
                  <DataTable
                    :value="rows"
                    data-key="bast_id"
                    size="small"
                    :loading="loading"
                    :row-class="rowClass"
                    @row-click="(e) => selectRow(e.data)"
                  >
                    <template #empty>
                      <div class="cb-empty">
                        <i class="pi pi-inbox" aria-hidden="true" />
                        <p>Belum ada BAST untuk filter ini.</p>
                      </div>
                    </template>
                    <Column field="bast_nomor" header="Nomor">
                      <template #body="{ data }">
                        <button type="button" class="cb-link" @click.stop="selectRow(data)">
                          {{ data.bast_nomor || 'Tanpa nomor' }}
                        </button>
                        <span class="cb-row-sub">{{ data.contract_nomor || data.paket_judul || '—' }}</span>
                      </template>
                    </Column>
                    <Column field="vendor_nama" header="Vendor" />
                    <Column header="Jenis" style="width: 8rem">
                      <template #body="{ data }">{{ bastJenisLabel(data.bast_jenis) }}</template>
                    </Column>
                    <Column header="Diajukan" style="width: 7rem">
                      <template #body="{ data }">{{ dt(data.bast_dikirim_pada) }}</template>
                    </Column>
                    <Column header="Status" style="width: 9rem">
                      <template #body="{ data }">
                        <RefStatusTag :status="data.bast_status" kind="bast" />
                      </template>
                    </Column>
                    <Column header="Aksi" style="width: 6rem">
                      <template #body="{ data }">
                        <Button
                          icon="pi pi-eye"
                          text
                          rounded
                          size="small"
                          aria-label="Lihat detail"
                          @click.stop="selectRow(data)"
                        />
                        <Button
                          v-if="can('bast_submit') && (data.bast_status === 'draft' || data.bast_status === 'rejected')"
                          icon="pi pi-pencil"
                          text
                          rounded
                          size="small"
                          aria-label="Ajukan ulang"
                          @click.stop="openSubmit(data)"
                        />
                      </template>
                    </Column>
                  </DataTable>
                </div>
                <footer class="cb-pager">
                  <div class="cb-pager-left">
                    <span>Baris per halaman</span>
                    <Select
                      v-model="limit"
                      :options="limitOptions"
                      option-label="label"
                      option-value="value"
                      size="small"
                      style="width: 5rem"
                      @update:model-value="onLimitChange"
                    />
                    <span>{{ rowRange }}</span>
                  </div>
                  <div class="cb-page-btns">
                    <button
                      type="button"
                      class="cb-page-btn"
                      aria-label="Halaman sebelumnya"
                      :disabled="page <= 1"
                      @click="goPage(page - 1)"
                    >
                      <i class="pi pi-angle-left" aria-hidden="true"></i>
                    </button>
                    <button
                      v-for="n in pageButtons"
                      :key="n"
                      type="button"
                      class="cb-page-btn"
                      :class="{ 'cb-page-btn--on': n === page }"
                      @click="goPage(n)"
                    >
                      {{ n }}
                    </button>
                    <button
                      type="button"
                      class="cb-page-btn"
                      aria-label="Halaman berikutnya"
                      :disabled="page >= pageCount"
                      @click="goPage(page + 1)"
                    >
                      <i class="pi pi-angle-right" aria-hidden="true"></i>
                    </button>
                  </div>
                </footer>
              </div>
            </TabPanel>

            <TabPanel value="handover">
              <div class="cb-tab-body">
                <div class="cb-table-scroll">
                  <DataTable
                    :value="handoverRows"
                    data-key="handover_request_id"
                    size="small"
                    :loading="handoverLoading"
                    :row-class="handoverRowClass"
                    @row-click="(e) => openHandover(e.data)"
                  >
                    <template #empty>
                      <div class="cb-empty">
                        <i class="pi pi-inbox" aria-hidden="true" />
                        <p>Belum ada permohonan serah terima.</p>
                      </div>
                    </template>
                    <Column field="handover_request_tipe" header="Jenis" />
                    <Column field="contract_nomor" header="Kontrak" />
                    <Column header="Diajukan">
                      <template #body="{ data }">{{ dt(data.handover_request_diajukan_pada) }}</template>
                    </Column>
                    <Column header="Status">
                      <template #body="{ data }">
                        <RefStatusTag :status="data.handover_request_status" kind="handover" />
                      </template>
                    </Column>
                  </DataTable>
                </div>
                <p class="cb-muted">{{ handoverTotal }} permohonan</p>
              </div>
            </TabPanel>

            <TabPanel value="inspect">
              <div class="cb-tab-body">
                <div class="cb-table-scroll">
                  <DataTable
                    :value="handoverRows"
                    data-key="handover_request_id"
                    size="small"
                    :loading="handoverLoading"
                    :row-class="handoverRowClass"
                    @row-click="(e) => openInspectDialog(e.data)"
                  >
                    <template #empty>
                      <div class="cb-empty">
                        <p>Pilih kontrak lalu muat serah terima.</p>
                      </div>
                    </template>
                    <Column field="handover_request_tipe" header="Jenis" />
                    <Column header="Jadwal">
                      <template #body="{ data }">{{ dt(data.handover_request_jadwal) }}</template>
                    </Column>
                    <Column header="Status">
                      <template #body="{ data }">
                        <RefStatusTag :status="data.handover_request_status" kind="handover" />
                      </template>
                    </Column>
                    <Column header="Aksi" style="width: 4rem">
                      <template #body="{ data }">
                        <Button
                          icon="pi pi-search"
                          text
                          rounded
                          size="small"
                          aria-label="Catat pemeriksaan"
                          @click.stop="openInspectDialog(data)"
                        />
                      </template>
                    </Column>
                  </DataTable>
                </div>
              </div>
            </TabPanel>

            <TabPanel value="finding">
              <div class="cb-tab-body">
                <div class="cb-table-scroll">
                  <DataTable
                    :value="findingRows"
                    data-key="inspection_finding_id"
                    size="small"
                    :loading="findingLoading"
                    @row-click="(e) => openFindingDialog(e.data)"
                  >
                    <template #empty>
                      <div class="cb-empty">
                        <i class="pi pi-inbox" aria-hidden="true" />
                        <p>Belum ada temuan untuk filter ini.</p>
                      </div>
                    </template>
                    <Column field="inspection_finding_uraian" header="Uraian" />
                    <Column field="inspection_finding_tingkat" header="Tingkat" style="width: 7rem" />
                    <Column header="Status" style="width: 9rem">
                      <template #body="{ data }">
                        <RefStatusTag :status="data.inspection_finding_status" kind="finding" />
                      </template>
                    </Column>
                    <Column header="Jatuh tempo" style="width: 8rem">
                      <template #body="{ data }">{{ dt(data.inspection_finding_jatuh_tempo) }}</template>
                    </Column>
                  </DataTable>
                </div>
              </div>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </section>
    </div>

    <BastSubmitDialog
      v-model:visible="showSubmit"
      :form="form"
      :error="pageError"
      :saving="saving"
      :locked="bastLocked"
      :can-submit="canSubmitUi"
      :jenis-options="jenisOptions"
      :lingkup-options="lingkupOptions"
      @submit="submitBast"
    />
    <HandoverDialog
      v-model:visible="showHandover"
      :form="handoverForm"
      :items="handoverItems"
      :error="pageError"
      :saving="saving"
      :tipe-options="handoverTipeOptions"
      @submit="submitHandover"
      @add-item="addHandoverItem"
      @remove-item="removeHandoverItem"
    />
    <InspectDialog
      v-model:visible="showInspect"
      :handover="selectedHandover"
      :form="inspectForm"
      :error="pageError"
      :saving="saving"
      :can-inspect="can('handover_inspect')"
      :can-submit-bast="can('bast_submit')"
      :hasil-options="hasilOptions"
      @inspect="inspectHandover"
      @issue-bast="issueBastFromHandover"
    />
    <FindingDialog
      v-model:visible="showFinding"
      :form="findingForm"
      :error="pageError"
      :saving="saving"
      :can-edit="canEditFindingUi"
      :inspection-options="inspectionOptions"
      :tingkat-options="tingkatOptions"
      :status-options="findingStatusOptions"
      @save="saveFinding"
      @reset="resetFindingForm"
    />
  </div>
</template>
