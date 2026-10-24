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
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import {
  bastJenisLabel,
  bastStatusLabel,
  bastStatusSeverity,
  findingStatusLabel,
  handoverStatusLabel,
  handoverStatusSeverity,
} from '../_shared/eprocBastHelpers.ts';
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
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();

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
/** Kata kunci pencarian. */
const keyword = ref('');
/** Filter status; null = semua. */
const filterStatus = ref(null);
/** Filter jenis; default pelaksanaan. */
const filterJenis = ref('execution');
/** Filter kontrak dari isian atau payload tab. */
const filterContractId = ref('');
/** Filter paket bila dibuka dari tahap. */
const filterPaketId = ref('');
/** BAST yang sedang dibuka di panel kanan. */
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

/** Pilihan status filter. */
const statusOptions = [
  { label: 'Semua status', value: null },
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

/** Pilihan jenis pada filter, termasuk semua. */
const jenisFilterOptions = [
  { label: 'Pelaksanaan', value: 'execution' },
  { label: 'Penutupan', value: 'closure' },
  { label: 'Semua jenis', value: null },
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

/** Offset paginator. */
const paginatorFirst = computed(() => (page.value - 1) * limit.value);

/** Dokumen yang sudah disahkan tidak diubah. */
const bastLocked = computed(() => {
  const row = selected.value;
  if (!row) return false;
  return row.bast_terkunci === true || row.bast_status === 'approved' || row.bast_status === 'voided';
});

/** Boleh memutuskan bila status menunggu keputusan. */
const canDecideUi = computed(() => {
  const st = selected.value?.bast_status;
  return st === 'submitted' || st === 'awaiting_approval';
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
      keyword: keyword.value || undefined,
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

/** Buka baris di panel kanan. */
function selectRow(row) {
  selected.value = row;
  hydrateForm(row);
  if (row?.bast_id) {
    loadDetail(row.bast_id);
  }
}

/** Terapkan filter dari awal halaman. */
function onSearch() {
  page.value = 1;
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

/** Ganti halaman daftar. */
function onPage(event) {
  const rowsPerPage = event.rows ?? limit.value;
  limit.value = rowsPerPage;
  page.value = Math.floor((event.first ?? 0) / rowsPerPage) + 1;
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
    const bastId = res.result?.bast_id ?? res.result?.result?.bast_id;
    await loadList();
    if (bastId) await loadDetail(bastId);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Setujui BAST yang sedang diajukan. */
async function approveBast() {
  if (!can('bast_approve') || !selected.value?.bast_id) return;
  const ok = await confirm(
    'Setujui BAST?',
    'BAST penutupan akan menandai kontrak selesai. BAST pelaksanaan tidak mengubah status kontrak.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bast', 'approve', {
      bast_id: selected.value.bast_id,
      note: form.note || undefined,
    });
    toast.success(res.message || 'BAST disetujui');
    await Promise.all([loadList(), loadDetail(selected.value.bast_id)]);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Tolak BAST yang sedang diajukan. */
async function rejectBast() {
  if (!can('bast_reject') || !selected.value?.bast_id) return;
  const ok = await confirm('Tolak BAST?', 'Pengaju dapat memperbaiki dokumen dan mengajukan ulang.');
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bast', 'reject', {
      bast_id: selected.value.bast_id,
      note: form.note || undefined,
    });
    toast.success(res.message || 'BAST ditolak');
    await Promise.all([loadList(), loadDetail(selected.value.bast_id)]);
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

watch(filterStatus, () => onSearch());
watch(filterJenis, () => onSearch());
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
    <EprocDomainCard
      title="Berita Acara Serah Terima"
      description="Pemeriksaan, temuan, dan BAST. Daftar awal menampilkan pelaksanaan; penutupan tetap bisa dipilih."
      icon="ti ti-clipboard-check"
    >
      <template #actions>
        <Button
          label="Muat ulang"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          :loading="loading"
          @click="boot"
        />
      </template>

      <AppPageAlert v-if="pageError" :message="pageError" class="mb-3" />

      <div class="cb-field cb-contract">
        <label for="cb-contract-filter">ID kontrak</label>
        <InputText
          id="cb-contract-filter"
          v-model="filterContractId"
          size="small"
          class="w-full"
          placeholder="ID kontrak"
          @keyup.enter="onSearch"
        />
      </div>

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
      <div class="cb-split">
        <div>
          <div class="cb-filters">
            <IconField>
              <InputIcon class="pi pi-search" />
              <InputText
                v-model="keyword"
                size="small"
                placeholder="Nomor / vendor / paket"
                @keyup.enter="onSearch"
              />
            </IconField>
            <Select
              v-model="filterStatus"
              :options="statusOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua status"
              size="small"
              style="min-width: 9rem"
            />
            <Select
              v-model="filterJenis"
              :options="jenisFilterOptions"
              option-label="label"
              option-value="value"
              placeholder="Semua jenis"
              size="small"
              style="min-width: 10rem"
            />
            <Button label="Terapkan" icon="pi pi-filter" size="small" outlined @click="onSearch" />
          </div>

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
                <div>{{ data.bast_nomor || '—' }}</div>
                <div class="cb-muted">{{ data.contract_nomor || data.paket_judul || '—' }}</div>
              </template>
            </Column>
            <Column field="vendor_nama" header="Vendor" />
            <Column header="Jenis" style="width: 8rem">
              <template #body="{ data }">
                {{ bastJenisLabel(data.bast_jenis) }}
              </template>
            </Column>
            <Column header="Diajukan" style="width: 7rem">
              <template #body="{ data }">
                {{ dt(data.bast_dikirim_pada) }}
              </template>
            </Column>
            <Column header="Status" style="width: 8rem">
              <template #body="{ data }">
                <Tag
                  :value="bastStatusLabel(data.bast_status)"
                  :severity="bastStatusSeverity(data.bast_status)"
                />
              </template>
            </Column>
          </DataTable>

          <AppPaginatorBar
            :first="paginatorFirst"
            :rows="limit"
            :total-records="total"
            record-label="BAST"
            @page="onPage"
          />
        </div>

        <div class="cb-detail">
          <p v-if="selected" class="cb-muted">
            {{ selected.paket_judul || 'Kontrak' }} · {{ selected.vendor_nama || '—' }}
          </p>
          <p v-else class="cb-muted">Pilih baris atau isi kontrak untuk mengajukan BAST baru.</p>
          <p v-if="bastLocked" class="cb-lock cb-muted">Dokumen ini sudah disahkan dan terkunci.</p>
          <p v-else-if="form.bast_jenis === 'execution'" class="cb-muted">
            Pelaksanaan memakai serah terima yang sudah diterima.
          </p>

          <div v-if="can('bast_submit') || selected" class="cb-form">
            <div class="cb-field">
              <label for="cb-contract">Kontrak</label>
              <InputText id="cb-contract" v-model="form.contract_id" size="small" class="w-full" :disabled="bastLocked" />
            </div>
            <div class="cb-field">
              <label for="cb-jenis">Jenis</label>
              <Select
                id="cb-jenis"
                v-model="form.bast_jenis"
                :options="jenisOptions"
                option-label="label"
                option-value="value"
                size="small"
                class="w-full"
                :disabled="bastLocked"
              />
            </div>
            <div class="cb-field">
              <label for="cb-lingkup">Lingkup</label>
              <Select
                id="cb-lingkup"
                v-model="form.bast_lingkup"
                :options="lingkupOptions"
                option-label="label"
                option-value="value"
                placeholder="Tidak diisi"
                size="small"
                class="w-full"
                :disabled="bastLocked"
              />
            </div>
            <div class="cb-field">
              <label for="cb-nomor">Nomor BAST</label>
              <InputText id="cb-nomor" v-model="form.bast_nomor" size="small" class="w-full" :disabled="bastLocked" />
            </div>
            <div class="cb-field">
              <label for="cb-handover">Serah terima</label>
              <InputText
                id="cb-handover"
                v-model="form.handover_request_id"
                size="small"
                class="w-full"
                :disabled="bastLocked"
                placeholder="ID serah terima yang sudah diterima"
              />
            </div>
            <div class="cb-field">
              <label for="cb-url">Tautan dokumen</label>
              <InputText id="cb-url" v-model="form.bast_dokumen_url" size="small" class="w-full" :disabled="bastLocked" />
            </div>
            <div class="cb-field">
              <label for="cb-pemeriksa">ID pemeriksa</label>
              <InputText
                id="cb-pemeriksa"
                v-model="form.bast_pemeriksa_user_id"
                size="small"
                class="w-full"
                :disabled="bastLocked"
              />
            </div>
            <div v-if="canDecideUi" class="cb-field">
              <label for="cb-note">Catatan keputusan</label>
              <InputText id="cb-note" v-model="form.note" size="small" class="w-full" />
            </div>
          </div>

          <div class="cb-actions">
            <Button
              v-if="can('bast_submit') && selected"
              label="Ajukan baru"
              icon="pi pi-plus"
              severity="secondary"
              outlined
              size="small"
              @click="startNew"
            />
            <Button
              v-if="canSubmitUi"
              label="Ajukan BAST"
              icon="pi pi-send"
              size="small"
              :loading="saving"
              @click="submitBast"
            />
            <Button
              v-if="can('bast_approve') && canDecideUi"
              label="Setujui"
              icon="pi pi-check"
              severity="success"
              size="small"
              :loading="saving"
              @click="approveBast"
            />
            <Button
              v-if="can('bast_reject') && canDecideUi"
              label="Tolak"
              icon="pi pi-times"
              severity="danger"
              outlined
              size="small"
              :loading="saving"
              @click="rejectBast"
            />
          </div>
        </div>
      </div>
            </div>
          </TabPanel>

          <TabPanel value="handover">
            <div class="cb-tab-body">
              <div class="cb-split">
                <div>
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
                        <Tag
                          :value="handoverStatusLabel(data.handover_request_status)"
                          :severity="handoverStatusSeverity(data.handover_request_status)"
                        />
                      </template>
                    </Column>
                  </DataTable>
                  <p class="cb-muted">{{ handoverTotal }} permohonan</p>
                </div>
                <div class="cb-detail">
                  <div v-if="can('handover_submit')" class="cb-form">
                    <div class="cb-field">
                      <label for="cb-htipe">Jenis serah terima</label>
                      <Select
                        id="cb-htipe"
                        v-model="handoverForm.tipe"
                        :options="handoverTipeOptions"
                        option-label="label"
                        option-value="value"
                        size="small"
                        class="w-full"
                      />
                    </div>
                    <div class="cb-field">
                      <label for="cb-hjadwal">Jadwal (opsional)</label>
                      <InputText id="cb-hjadwal" v-model="handoverForm.jadwal" type="datetime-local" size="small" class="w-full" />
                    </div>
                    <div class="cb-field">
                      <span class="cb-muted">Lingkup yang diserahkan</span>
                      <div v-for="(item, index) in handoverItems" :key="index" class="cb-item-row">
                        <InputText v-model="item.contract_item_id" size="small" placeholder="ID item" />
                        <InputText v-model="item.contract_milestone_id" size="small" placeholder="ID milestone" />
                        <InputText v-model="item.qty_minta" size="small" placeholder="Jumlah" />
                        <Button icon="pi pi-times" severity="danger" text size="small" aria-label="Hapus baris" @click="removeHandoverItem(index)" />
                      </div>
                      <Button label="Tambah baris" icon="pi pi-plus" size="small" text @click="addHandoverItem" />
                    </div>
                    <Button label="Ajukan serah terima" icon="pi pi-send" size="small" :loading="saving" @click="submitHandover" />
                  </div>
                  <p v-if="selectedHandover" class="cb-muted">
                    Status: {{ handoverStatusLabel(handoverStatus) }}
                  </p>
                </div>
              </div>
            </div>
          </TabPanel>

          <TabPanel value="inspect">
            <div class="cb-tab-body">
              <div class="cb-split">
                <DataTable
                  :value="handoverRows"
                  data-key="handover_request_id"
                  size="small"
                  :loading="handoverLoading"
                  :row-class="handoverRowClass"
                  @row-click="(e) => openHandover(e.data)"
                >
                  <template #empty>
                    <div class="cb-empty"><p>Pilih kontrak lalu muat serah terima.</p></div>
                  </template>
                  <Column field="handover_request_tipe" header="Jenis" />
                  <Column header="Jadwal">
                    <template #body="{ data }">{{ dt(data.handover_request_jadwal) }}</template>
                  </Column>
                  <Column header="Status">
                    <template #body="{ data }">
                      <Tag
                        :value="handoverStatusLabel(data.handover_request_status)"
                        :severity="handoverStatusSeverity(data.handover_request_status)"
                      />
                    </template>
                  </Column>
                </DataTable>
                <div class="cb-detail">
                  <p v-if="!selectedHandover" class="cb-muted">Pilih permohonan untuk mencatat pemeriksaan.</p>
                  <template v-else>
                    <p class="cb-muted">Hasil terakhir mengikuti status {{ handoverStatusLabel(handoverStatus) }}.</p>
                    <div v-if="can('handover_inspect')" class="cb-form">
                      <div class="cb-field">
                        <label for="cb-ijadwal">Jadwal pemeriksaan</label>
                        <InputText id="cb-ijadwal" v-model="inspectForm.jadwal" type="datetime-local" size="small" class="w-full" />
                      </div>
                      <div class="cb-actions">
                        <Button
                          label="Jadwalkan"
                          icon="pi pi-calendar"
                          size="small"
                          outlined
                          :disabled="handoverStatus !== 'submitted' && handoverStatus !== 'rectification_required'"
                          :loading="saving"
                          @click="inspectHandover('schedule')"
                        />
                        <Button
                          label="Mulai inspeksi"
                          icon="pi pi-play"
                          size="small"
                          outlined
                          :disabled="handoverStatus !== 'scheduled' && handoverStatus !== 'rectification_required'"
                          :loading="saving"
                          @click="inspectHandover('start')"
                        />
                      </div>
                      <div class="cb-field">
                        <label for="cb-hasil">Hasil</label>
                        <Select
                          id="cb-hasil"
                          v-model="inspectForm.hasil"
                          :options="hasilOptions"
                          option-label="label"
                          option-value="value"
                          size="small"
                          class="w-full"
                          :disabled="handoverStatus !== 'inspecting'"
                        />
                      </div>
                      <div class="cb-field">
                        <label for="cb-catatan">Catatan</label>
                        <Textarea id="cb-catatan" v-model="inspectForm.catatan" rows="3" auto-resize class="w-full" :disabled="handoverStatus !== 'inspecting'" />
                      </div>
                      <Button
                        label="Catat hasil"
                        icon="pi pi-check"
                        size="small"
                        :disabled="handoverStatus !== 'inspecting'"
                        :loading="saving"
                        @click="inspectHandover('outcome')"
                      />
                    </div>
                    <Button
                      v-if="can('bast_submit') && handoverStatus === 'accepted'"
                      label="Ajukan BAST dari serah terima ini"
                      icon="pi pi-file"
                      size="small"
                      class="mt-2"
                      @click="issueBastFromHandover"
                    />
                  </template>
                </div>
              </div>
            </div>
          </TabPanel>

          <TabPanel value="finding">
            <div class="cb-tab-body">
              <DataTable :value="findingRows" data-key="inspection_finding_id" size="small" :loading="findingLoading" @row-click="(e) => editFinding(e.data)">
                <template #empty>
                  <div class="cb-empty">
                    <i class="pi pi-inbox" aria-hidden="true" />
                    <p>Belum ada temuan untuk filter ini.</p>
                  </div>
                </template>
                <Column field="inspection_finding_uraian" header="Uraian" />
                <Column field="inspection_finding_tingkat" header="Tingkat" style="width: 7rem" />
                <Column header="Status" style="width: 8rem">
                  <template #body="{ data }">{{ findingStatusLabel(data.inspection_finding_status) }}</template>
                </Column>
                <Column header="Jatuh tempo" style="width: 8rem">
                  <template #body="{ data }">{{ dt(data.inspection_finding_jatuh_tempo) }}</template>
                </Column>
              </DataTable>
              <div v-if="can('finding_upsert')" class="cb-detail">
                <p v-if="!canEditFindingUi" class="cb-muted">Pilih serah terima yang sedang diperiksa atau diperbaiki.</p>
                <div v-else class="cb-form">
                  <div class="cb-field">
                    <label for="cb-ins">Pemeriksaan</label>
                    <Select
                      id="cb-ins"
                      v-model="findingForm.handover_inspection_id"
                      :options="inspectionOptions"
                      option-label="label"
                      option-value="value"
                      placeholder="Pilih pemeriksaan"
                      size="small"
                      class="w-full"
                      :disabled="!!findingForm.inspection_finding_id"
                    />
                  </div>
                  <div class="cb-field">
                    <label for="cb-uraian">Uraian temuan</label>
                    <Textarea id="cb-uraian" v-model="findingForm.uraian" rows="3" auto-resize class="w-full" />
                  </div>
                  <div class="cb-field">
                    <label for="cb-tingkat">Tingkat</label>
                    <Select id="cb-tingkat" v-model="findingForm.tingkat" :options="tingkatOptions" option-label="label" option-value="value" size="small" class="w-full" />
                  </div>
                  <div class="cb-field">
                    <label for="cb-fstatus">Status</label>
                    <Select id="cb-fstatus" v-model="findingForm.status" :options="findingStatusOptions" option-label="label" option-value="value" size="small" class="w-full" />
                  </div>
                  <div class="cb-field">
                    <label for="cb-due">Jatuh tempo</label>
                    <InputText id="cb-due" v-model="findingForm.jatuh_tempo" type="date" size="small" class="w-full" />
                  </div>
                  <div class="cb-actions">
                    <Button label="Simpan temuan" icon="pi pi-save" size="small" :loading="saving" @click="saveFinding" />
                    <Button label="Temuan baru" icon="pi pi-plus" size="small" severity="secondary" outlined @click="resetFindingForm" />
                  </div>
                </div>
              </div>
            </div>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </EprocDomainCard>
  </div>
</template>
