<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import DataTable from 'primevue/datatable';
import { useApi } from '@/composables/useApi';
import { useListSummaryToggle } from '@/composables/useListSummaryToggle';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import ClosureSayaView from './components/ClosureSayaView.vue';
import './contract-closure.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'contract-closure';

// Dispatcher API + RBAC + toast + formatter + metadata boot
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const auth = useAuthStore();
/** Toggle kartu ringkasan — default tersembunyi. */
const { showSummary, summaryToggleLabel, summaryToggleIcon, toggleSummary } = useListSummaryToggle();
/** Navigasi tab ke modul BAST tanpa memanggil API modul lain. */
const modulesStore = useModulesStore();
const { formatUserFacingError, formatDate, formatCurrency } = useUtils();
/** Akun penyedia: hanya melihat kontrak miliknya (aksi kontrak_saya_*), bukan layar kelola panitia. */
const isPenyedia = computed(() => can('kontrak_saya_list') && !can('kontrak_list'));

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Sedang menyimpan. */
const saving = ref(false);
/** Tab aktif detail. */
const activeTab = ref('ringkas');
/** Baris daftar kontrak. */
const rows = ref([]);
/** Total paginasi. */
const total = ref(0);
/** Halaman saat ini. */
const page = ref(1);
/** Limit per halaman. */
const limit = ref(25);
/** Keyword pencarian. */
const keyword = ref('');
/** Filter status ('' = semua). */
const filterStatus = ref('');
/** Dialog buat kontrak. */
const showCreate = ref(false);
/** Ringkasan jumlah per status (dari list, tanpa filter status). */
const statusCounts = ref({});
/** Filter jatuh tempo. */
const filterJatuhTempo = ref(false);
/** Kontrak terpilih (detail). */
const selectedId = ref(null);
/** Detail kontrak + closure. */
const detail = ref(null);
/** Opsi paket siap kontrak. */
const paketOptions = ref([]);
/** Paket untuk insert. */
const insertPaketId = ref(null);

/** Form insert kontrak. */
const insertForm = reactive({
  contract_nomor: '',
  contract_nilai: null,
  contract_mulai: null,
  contract_selesai: null,
});

/** Form versi dokumen. */
const versiForm = reactive({
  contract_version_tipe: 'draft',
  contract_version_url: '',
  contract_version_nomor: null,
});

/** Form PO/SPK. */
const poForm = reactive({
  po_spk_nominal: null,
  po_spk_ruang_lingkup: '',
  po_spk_status: 'draft',
  po_spk_termin_json: '',
});

/** Form Agreement. */
const agreementForm = reactive({
  agreement_url: '',
  agreement_tanggal_tanda_tangan: null,
});

/** Form handoff/return Legal (pola A). */
const legalForm = reactive({
  contract_legal_tanggal: null,
  contract_legal_alasan_kembali: '',
});

/** Form Kick Off. */
const kickOffForm = reactive({
  kick_off_jadwal: null,
  kick_off_notulen_url: '',
});

/** Opsi status kontrak; nilai kosong = semua. */
const statusOptions = [
  { label: 'Semua status', value: '' },
  { label: 'Draf', value: 'draft' },
  { label: 'Berjalan', value: 'active' },
  { label: 'Selesai', value: 'completed' },
  { label: 'Dibatalkan', value: 'cancelled' },
];

/** Cari node modul di pohon boot. */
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
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Penutupan Kontrak');
/** Subjudul = description. */
const moduleSubtitle = computed(() => String(fwModule.value?.description ?? '').trim());
/** Grup menu untuk breadcrumb. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb terakhir. */
const breadcrumbCurrent = computed(() => {
  const m = moduleTitle.value.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : moduleTitle.value;
});

/** Jumlah kartu ringkasan. */
const jumlahTotal = computed(() => Number(statusCounts.value.total ?? Object.values(statusCounts.value).reduce((a, b) => a + Number(b || 0), 0)));
const jumlahDraft = computed(() => Number(statusCounts.value.draft ?? 0));
const jumlahBerjalan = computed(() => Number(statusCounts.value.active ?? 0));
const jumlahSelesai = computed(() => Number(statusCounts.value.completed ?? 0));

/** Halaman aktif dan jendela nomor. */
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / limit.value)));
const pageNumbers = computed(() => {
  const size = Math.min(5, pageCount.value);
  let start = Math.max(1, page.value - 2);
  if (start + size - 1 > pageCount.value) start = Math.max(1, pageCount.value - size + 1);
  return Array.from({ length: size }, (_, i) => start + i);
});
/** Rentang baris yang tampil. */
const rangeText = computed(() => {
  if (total.value === 0) return '0';
  return `${(page.value - 1) * limit.value + 1}–${Math.min(page.value * limit.value, total.value)}`;
});

/** Opsi tipe versi. */
const versiTipeOptions = [
  { label: 'draft', value: 'draft' },
  { label: 'revisi', value: 'revisi' },
  { label: 'addendum', value: 'addendum' },
];

/** Opsi status PO. */
const poStatusOptions = [
  { label: 'draft', value: 'draft' },
  { label: 'issued', value: 'issued' },
  { label: 'aktif', value: 'aktif' },
  { label: 'selesai', value: 'selesai' },
];

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Format tanggal tampilan. */
function dt(val) {
  if (!val) return '—';
  try {
    return formatDate(val);
  } catch {
    return String(val);
  }
}

/** Format nilai uang. */
function money(val) {
  if (val == null || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Severity status kontrak. */
function statusSeverity(status) {
  switch (String(status || '').trim()) {
    case 'active':
      return 'info';
    case 'completed':
      return 'success';
    case 'cancelled':
      return 'danger';
    default:
      return 'secondary';
  }
}

/** Pola penutupan kontrak terpilih. */
const detailPola = computed(() => String(detail.value?.contract_pola_penutupan ?? '').trim());

/** Pola A — handoff Legal. */
const isPolaA = computed(() => detailPola.value === 'legal_handoff');

/** Pola C — SPK sederhana. */
const isPolaC = computed(() => detailPola.value === 'simple_spk');

/** Record handoff Legal dari detail. */
const legalRecord = computed(() => detail.value?.contract_legal ?? null);

/** Kick Off pertama (satu per kontrak). */
const kickOffRecord = computed(() => {
  const list = detail.value?.kick_off;
  return Array.isArray(list) && list.length ? list[0] : null;
});

/** Boleh handoff ke Legal. */
const canHandoffUi = computed(() => {
  if (!isPolaA.value || !detail.value) return false;
  const st = legalRecord.value?.contract_legal_status ?? 'draft';
  const ks = detail.value.contract_status ?? '';
  if (ks === 'completed' || ks === 'cancelled') return false;
  return st === 'draft' || st === 'dikembalikan';
});

/** Boleh return dari Legal. */
const canReturnUi = computed(
  () => isPolaA.value && legalRecord.value?.contract_legal_status === 'handoff',
);

/** Boleh tutup kontrak pola C. */
const canTutupSimpleUi = computed(() => {
  if (!isPolaC.value || !detail.value) return false;
  const ks = detail.value.contract_status ?? '';
  if (ks === 'completed' || ks === 'cancelled') return false;
  const versiCount = Array.isArray(detail.value.versi) ? detail.value.versi.length : 0;
  return versiCount > 0;
});

/** Label badge pola penutupan. */
function polaLabel(pola) {
  switch (String(pola || '').trim()) {
    case 'legal_handoff':
      return 'Pola A — Legal';
    case 'simple_spk':
      return 'Pola C — SPK';
    default:
      return 'Pola B — PO/BAST';
  }
}

/** Severity status handoff Legal. */
function legalSeverity(status) {
  switch (String(status || '').trim()) {
    case 'handoff':
      return 'warn';
    case 'dikembalikan':
      return 'danger';
    case 'selesai':
      return 'success';
    default:
      return 'secondary';
  }
}

/** Isi form dari detail. */
function hydrateFormsFromDetail(d) {
  if (!d) return;
  poForm.po_spk_nominal = d.po_spk?.po_spk_nominal ?? null;
  poForm.po_spk_ruang_lingkup = d.po_spk?.po_spk_ruang_lingkup ?? '';
  poForm.po_spk_status = d.po_spk?.po_spk_status ?? 'draft';
  const termin = d.po_spk?.po_spk_termin;
  poForm.po_spk_termin_json = termin != null ? JSON.stringify(termin, null, 2) : '';
  agreementForm.agreement_url = d.agreement?.agreement_url ?? '';
  agreementForm.agreement_tanggal_tanda_tangan = d.agreement?.agreement_tanggal_tanda_tangan
    ? new Date(d.agreement.agreement_tanggal_tanda_tangan)
    : null;
  legalForm.contract_legal_tanggal = d.contract_legal?.contract_legal_tanggal
    ? new Date(d.contract_legal.contract_legal_tanggal)
    : null;
  legalForm.contract_legal_alasan_kembali = d.contract_legal?.contract_legal_alasan_kembali ?? '';
  const ko = Array.isArray(d.kick_off) && d.kick_off.length ? d.kick_off[0] : null;
  kickOffForm.kick_off_jadwal = ko?.kick_off_jadwal ? new Date(ko.kick_off_jadwal) : null;
  kickOffForm.kick_off_notulen_url = ko?.kick_off_notulen_url ?? '';
}

/** Muat daftar kontrak. */
async function loadList() {
  if (!can('kontrak_list') && !can('data_list')) {
    rows.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'kontrak', 'list', {
      page: page.value,
      limit: limit.value,
      keyword: keyword.value.trim() || undefined,
      contract_status: filterStatus.value || undefined,
      jatuh_tempo: filterJatuhTempo.value ? 1 : undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    const counts = res.summary?.status_counts ?? {};
    statusCounts.value = { ...counts, total: Number(res.summary?.total ?? 0) };
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Muat picklist paket siap kontrak. */
async function loadPaketPicklist() {
  if (!can('kontrak_paket_picklist')) {
    paketOptions.value = [];
    return;
  }
  try {
    const res = await module(MODULE_ID, 'kontrak', 'paket_picklist', {});
    paketOptions.value = unwrapList(res.result).map((p) => ({
      label: `${p.paket_judul || 'Paket'} — ${p.vendor_nama || p.vendor_id_pemenang || 'vendor'}`,
      value: p.paket_id,
      paket_hps: p.paket_hps,
    }));
  } catch {
    paketOptions.value = [];
  }
}

/** Muat detail kontrak. */
async function loadDetail(kontrakId) {
  if (!kontrakId || !can('kontrak_get')) {
    detail.value = null;
    return;
  }
  try {
    const res = await module(MODULE_ID, 'kontrak', 'get', { contract_id: kontrakId });
    detail.value = res.result?.result ?? res.result ?? null;
    hydrateFormsFromDetail(detail.value);
  } catch (e) {
    detail.value = null;
    toast.error(formatUserFacingError(e));
  }
}

/** Pilih baris kontrak. */
async function selectRow(row) {
  selectedId.value = row?.contract_id ?? null;
  activeTab.value = 'ringkas';
  await loadDetail(selectedId.value);
}

/** Boot halaman. */
async function boot() {
  pageError.value = '';
  await Promise.all([loadList(), loadPaketPicklist()]);
}

/** Buat kontrak dari penetapan. */
async function createKontrak() {
  if (!can('kontrak_insert') || !insertPaketId.value) return;
  saving.value = true;
  try {
    const payload = {
      paket_id: insertPaketId.value,
      contract_nomor: insertForm.contract_nomor || undefined,
      contract_nilai: insertForm.contract_nilai,
      contract_mulai: insertForm.contract_mulai
        ? new Date(insertForm.contract_mulai).toISOString().slice(0, 10)
        : undefined,
      contract_selesai: insertForm.contract_selesai
        ? new Date(insertForm.contract_selesai).toISOString().slice(0, 10)
        : undefined,
    };
    const res = await module(MODULE_ID, 'kontrak', 'insert', payload);
    toast.success(res.message || 'Kontrak dibuat');
    showCreate.value = false;
    insertPaketId.value = null;
    insertForm.contract_nomor = '';
    insertForm.contract_nilai = null;
    insertForm.contract_mulai = null;
    insertForm.contract_selesai = null;
    await Promise.all([loadList(), loadPaketPicklist()]);
    const newId = res.result?.contract_id ?? res.result?.result?.contract_id;
    if (newId) {
      selectedId.value = newId;
      await loadDetail(newId);
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tambah versi dokumen. */
async function addVersi() {
  if (!can('kontrak_versi_add') || !selectedId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'kontrak', 'versi_add', {
      contract_id: selectedId.value,
      contract_version_tipe: versiForm.contract_version_tipe,
      contract_version_url: versiForm.contract_version_url || undefined,
      contract_version_nomor: versiForm.contract_version_nomor || undefined,
    });
    toast.success(res.message || 'Versi ditambahkan');
    versiForm.contract_version_url = '';
    versiForm.contract_version_nomor = null;
    await loadDetail(selectedId.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Simpan PO/SPK. */
async function savePoSpk() {
  if (!can('po_spk_upsert') || !selectedId.value) return;
  saving.value = true;
  try {
    let termin;
    const raw = String(poForm.po_spk_termin_json || '').trim();
    if (raw !== '') {
      termin = JSON.parse(raw);
    } else {
      termin = null;
    }
    const res = await module(MODULE_ID, 'po_spk', 'upsert', {
      contract_id: selectedId.value,
      po_spk_nominal: poForm.po_spk_nominal,
      po_spk_ruang_lingkup: poForm.po_spk_ruang_lingkup,
      po_spk_status: poForm.po_spk_status,
      po_spk_termin: termin,
    });
    toast.success(res.message || 'PO/SPK disimpan');
    await Promise.all([loadDetail(selectedId.value), loadList()]);
  } catch (e) {
    if (e instanceof SyntaxError) {
      toast.error('Format JSON Term of Payment tidak valid.');
    } else {
      toast.error(formatUserFacingError(e));
    }
  } finally {
    saving.value = false;
  }
}

/** Simpan Agreement. */
async function saveAgreement() {
  if (!can('agreement_upsert') || !selectedId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'agreement', 'upsert', {
      contract_id: selectedId.value,
      agreement_url: agreementForm.agreement_url || undefined,
      agreement_tanggal_tanda_tangan: agreementForm.agreement_tanggal_tanda_tangan
        ? new Date(agreementForm.agreement_tanggal_tanda_tangan).toISOString().slice(0, 10)
        : undefined,
    });
    toast.success(res.message || 'Agreement disimpan');
    await loadDetail(selectedId.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka modul BAST pada tab baru, membawa kontrak yang sedang dibuka. */
function openBastModule() {
  modulesStore.openModule(
    {
      module_id: 'contract-bast',
      name: 'Berita Acara Serah Terima',
      icon: 'ti ti-clipboard-check',
    },
    false,
    selectedId.value ? { contract_id: selectedId.value } : null,
    true,
  );
}

/** Handoff kontrak ke Legal (pola A). */
async function handoffLegal() {
  if (!can('kontrak_handoff_legal') || !selectedId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'kontrak', 'handoff_legal', {
      contract_id: selectedId.value,
      contract_legal_tanggal: legalForm.contract_legal_tanggal
        ? new Date(legalForm.contract_legal_tanggal).toISOString().slice(0, 10)
        : undefined,
    });
    toast.success(res.message || 'Diserahkan ke Legal');
    await loadDetail(selectedId.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Kembalikan dari Legal ke Tim Pengadaan. */
async function returnLegal() {
  if (!can('kontrak_return_legal') || !selectedId.value) return;
  if (!String(legalForm.contract_legal_alasan_kembali || '').trim()) {
    toast.error('Isi alasan pengembalian.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'kontrak', 'return_legal', {
      contract_id: selectedId.value,
      contract_legal_alasan_kembali: legalForm.contract_legal_alasan_kembali,
    });
    toast.success(res.message || 'Dikembalikan ke pengadaan');
    await loadDetail(selectedId.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Simpan Kick Off. */
async function saveKickOff() {
  if (!can('kick_off_upsert') || !selectedId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'kick_off', 'upsert', {
      contract_id: selectedId.value,
      kick_off_jadwal: kickOffForm.kick_off_jadwal
        ? new Date(kickOffForm.kick_off_jadwal).toISOString()
        : null,
      kick_off_notulen_url: kickOffForm.kick_off_notulen_url || null,
    });
    toast.success(res.message || 'Kick Off disimpan');
    await loadDetail(selectedId.value);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Catat TTE internal pada kontrak. */
async function signTte() {
  if (!can('kontrak_tte_sign') || !selectedId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'kontrak_tte', 'sign', {
      tte_entitas: 'kontrak',
      tte_entitas_id: selectedId.value,
    });
    toast.success(res?.message || 'TTE tercatat.');
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tutup kontrak pola C (simple SPK). */
async function tutupSimpleKontrak() {
  if (!can('kontrak_tutup_simple') || !selectedId.value) return;
  const ok = await confirm(
    'Tutup kontrak?',
    'Kontrak pola SPK sederhana akan ditandai selesai. Agreement opsional.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'kontrak', 'tutup_simple', {
      contract_id: selectedId.value,
    });
    toast.success(res.message || 'Kontrak ditutup');
    await Promise.all([loadDetail(selectedId.value), loadList()]);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Cari / filter list. */
function onSearch() {
  page.value = 1;
  loadList();
}

/** Pindah halaman daftar. */
function goPage(p) {
  const next = Math.min(Math.max(1, p), pageCount.value);
  if (next === page.value) return;
  page.value = next;
  loadList();
}

/** Label status untuk tabel. */
function statusLabel(status) {
  switch (String(status || '').trim()) {
    case 'draft':
      return 'Draf';
    case 'active':
      return 'Berjalan';
    case 'completed':
      return 'Selesai';
    case 'cancelled':
      return 'Dibatalkan';
    default:
      return status || '—';
  }
}

/** Kelas baris kontrak yang sedang dibuka. */
function kontrakRowClass(row) {
  return row.contract_id === selectedId.value ? 'ek-row-selected' : '';
}

watch(filterJatuhTempo, () => onSearch());

watch(insertPaketId, (id) => {
  const hit = paketOptions.value.find((p) => p.value === id);
  if (hit && insertForm.contract_nilai == null && hit.paket_hps != null) {
    insertForm.contract_nilai = Number(hit.paket_hps);
  }
});

onMounted(boot);
</script>

<template>
  <div class="module-contract-closure">
    <ClosureSayaView v-if="isPenyedia" :module-id="MODULE_ID" />
    <div v-else class="pl-page">
      <AppPageAlert v-if="pageError" :message="pageError" />

      <nav class="pl-crumbs" aria-label="Breadcrumb">
        <i class="pi pi-home" aria-hidden="true"></i>
        <template v-if="breadcrumbGroup">
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <span>{{ breadcrumbGroup }}</span>
        </template>
        <span class="pl-crumbs-sep">/</span>
        <strong>{{ breadcrumbCurrent }}</strong>
      </nav>

      <header class="pl-head">
        <div class="min-w-0">
          <h1 class="pl-title">{{ moduleTitle }}</h1>
          <p v-if="moduleSubtitle" class="pl-subtitle">{{ moduleSubtitle }}</p>
        </div>
        <div class="pl-head-actions flex flex-wrap align-items-center gap-2">
          <Button
            :icon="summaryToggleIcon"
            :label="summaryToggleLabel"
            severity="secondary"
            outlined
            size="small"
            :aria-pressed="showSummary"
            @click="toggleSummary"
          />
          <Button icon="pi pi-refresh" severity="secondary" outlined size="small" aria-label="Muat ulang daftar" :loading="loading" @click="boot" />
          <Button v-if="can('kontrak_insert')" label="Buat kontrak" icon="pi pi-plus" size="small" @click="showCreate = true" />
        </div>
      </header>

      <section v-if="showSummary" class="pl-kpis" aria-label="Ringkasan">
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-list" aria-hidden="true"></i></span>
          <div><span class="pl-kpi-label">Total</span><strong class="pl-kpi-value">{{ jumlahTotal }}</strong></div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--orange"><i class="pi pi-file" aria-hidden="true"></i></span>
          <div><span class="pl-kpi-label">Draf</span><strong class="pl-kpi-value">{{ jumlahDraft }}</strong></div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--blue"><i class="pi pi-spinner" aria-hidden="true"></i></span>
          <div><span class="pl-kpi-label">Berjalan</span><strong class="pl-kpi-value">{{ jumlahBerjalan }}</strong></div>
        </article>
        <article class="pl-kpi">
          <span class="pl-kpi-icon pl-kpi-icon--green"><i class="pi pi-check-circle" aria-hidden="true"></i></span>
          <div><span class="pl-kpi-label">Selesai</span><strong class="pl-kpi-value">{{ jumlahSelesai }}</strong></div>
        </article>
      </section>

      <section class="pl-filters">
        <div class="pl-filter">
          <label for="cc-f-status">Status</label>
          <Select
            id="cc-f-status"
            v-model="filterStatus"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            size="small"
            placeholder="Semua status"
            class="w-full"
            @change="onSearch"
          />
        </div>
        <div class="pl-filter cc-check">
          <Checkbox v-model="filterJatuhTempo" binary input-id="cc-jt" />
          <label for="cc-jt">Jatuh tempo</label>
        </div>
        <div class="pl-search">
          <i class="pi pi-search" aria-hidden="true"></i>
          <input
            v-model="keyword"
            type="text"
            placeholder="Cari judul paket, vendor, atau nomor"
            aria-label="Cari kontrak"
            @keydown.enter="onSearch"
          />
          <button v-if="keyword" type="button" class="pl-search-clear" aria-label="Hapus kata kunci" @click="keyword = ''; onSearch()">
            <i class="pi pi-times" aria-hidden="true"></i>
          </button>
        </div>
      </section>

      <section class="pl-table-card">
        <div class="pl-table-scroll">
          <DataTable
            :value="rows"
            :loading="loading"
            data-key="contract_id"
            class="pl-table"
            :row-class="kontrakRowClass"
            @row-click="(e) => selectRow(e.data)"
          >
            <template #empty>
              <div class="pl-empty">
                <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                <p>Belum ada kontrak untuk filter ini.</p>
              </div>
            </template>
            <Column field="paket_judul" header="Paket">
              <template #body="{ data }">
                <button type="button" class="pl-link" @click.stop="selectRow(data)">{{ data.paket_judul || '—' }}</button>
                <div class="pl-sub">{{ data.contract_nomor || 'Nomor belum terbit' }}</div>
              </template>
            </Column>
            <Column field="vendor_nama" header="Vendor" />
            <Column field="contract_nilai" header="Nilai" style="width: 8rem">
              <template #body="{ data }">{{ money(data.contract_nilai) }}</template>
            </Column>
            <Column field="contract_selesai" header="Selesai" style="width: 7rem">
              <template #body="{ data }">{{ dt(data.contract_selesai) }}</template>
            </Column>
            <Column field="contract_status" header="Status" style="width: 8rem">
              <template #body="{ data }">
                <Tag :value="statusLabel(data.contract_status)" :severity="statusSeverity(data.contract_status)" />
              </template>
            </Column>
            <Column field="contract_pola_penutupan" header="Pola" style="width: 9rem">
              <template #body="{ data }">
                <Tag :value="polaLabel(data.contract_pola_penutupan)" severity="info" />
              </template>
            </Column>
            <Column header="Aksi" style="width: 4rem">
              <template #body="{ data }">
                <button type="button" class="pl-icon-btn" aria-label="Lihat detail kontrak" @click.stop="selectRow(data)">
                  <i class="pi pi-eye" aria-hidden="true"></i>
                </button>
              </template>
            </Column>
          </DataTable>
        </div>
        <footer class="pl-pager">
          <div class="pl-pager-left">
            <span>{{ rangeText }} dari <strong>{{ total }}</strong> kontrak</span>
          </div>
          <nav class="pl-pager-right" aria-label="Navigasi halaman">
            <button type="button" class="pl-page-btn" :disabled="page <= 1" aria-label="Halaman sebelumnya" @click="goPage(page - 1)">
              <i class="pi pi-angle-left" aria-hidden="true"></i>
            </button>
            <button
              v-for="n in pageNumbers"
              :key="n"
              type="button"
              class="pl-page-btn"
              :class="{ 'pl-page-btn--on': n === page }"
              :aria-current="n === page ? 'page' : undefined"
              @click="goPage(n)"
            >{{ n }}</button>
            <button type="button" class="pl-page-btn" :disabled="page >= pageCount" aria-label="Halaman berikutnya" @click="goPage(page + 1)">
              <i class="pi pi-angle-right" aria-hidden="true"></i>
            </button>
          </nav>
        </footer>
      </section>

      <section v-if="detail" class="pl-table-card cc-detail">
        <div class="cc-detail-head">
          <div>
            <div class="ek-meta">
              <Tag :value="statusLabel(detail.contract_status)" :severity="statusSeverity(detail.contract_status)" />
              <Tag :value="polaLabel(detail.contract_pola_penutupan)" severity="info" />
              <Tag
                v-if="legalRecord?.contract_legal_status"
                :value="`Legal: ${legalRecord.contract_legal_status}`"
                :severity="legalSeverity(legalRecord.contract_legal_status)"
              />
            </div>
            <p class="ek-muted mb-0">{{ detail.paket_judul }} · {{ detail.vendor_nama || detail.vendor_id }}</p>
          </div>
        </div>
              <Tabs v-model:value="activeTab">
                <TabList>
                  <Tab value="ringkas">
                    <span class="inline-flex align-items-center gap-2">
                      <i class="pi pi-info-circle" aria-hidden="true" />
                      Ringkas
                    </span>
                  </Tab>
                  <Tab value="versi">
                    <span class="inline-flex align-items-center gap-2">
                      <i class="pi pi-copy" aria-hidden="true" />
                      Versi
                    </span>
                  </Tab>
                  <Tab value="po">
                    <span class="inline-flex align-items-center gap-2">
                      <i class="pi pi-file" aria-hidden="true" />
                      PO/SPK
                    </span>
                  </Tab>
                  <Tab value="agreement">
                    <span class="inline-flex align-items-center gap-2">
                      <i class="pi pi-pencil" aria-hidden="true" />
                      Agreement
                    </span>
                  </Tab>
                  <Tab v-if="isPolaA" value="legal">
                    <span class="inline-flex align-items-center gap-2">
                      <i class="pi pi-briefcase" aria-hidden="true" />
                      Legal
                    </span>
                  </Tab>
                  <Tab value="kickoff">
                    <span class="inline-flex align-items-center gap-2">
                      <i class="pi pi-calendar" aria-hidden="true" />
                      Kick Off
                    </span>
                  </Tab>
                </TabList>
                <TabPanels>
                  <TabPanel value="ringkas">
                    <p class="ek-muted">Nomor: {{ detail.contract_nomor || '—' }}</p>
                    <p class="ek-muted">Nilai: {{ money(detail.contract_nilai) }}</p>
                    <p class="ek-muted">
                      Periode: {{ dt(detail.contract_mulai) }} – {{ dt(detail.contract_selesai) }}
                    </p>
                    <Message v-if="isPolaC" severity="info" class="mt-2 mb-2" :closable="false">
                      Pola C: cukup versi dokumen SPK. Agreement opsional. BAST ada di modul
                      Berita Acara Serah Terima. Tutup kontrak setelah versi diunggah.
                    </Message>
                    <div v-if="isPolaA && (can('kontrak_handoff_legal') || can('kontrak_return_legal'))" class="ek-actions mt-2">
                      <Button
                        v-if="can('kontrak_handoff_legal') && canHandoffUi"
                        label="Handoff ke Legal"
                        icon="pi pi-send"
                        size="small"
                        :loading="saving"
                        @click="handoffLegal"
                      />
                      <Button
                        v-if="can('kontrak_return_legal') && canReturnUi"
                        label="Kembalikan ke pengadaan"
                        icon="pi pi-replay"
                        severity="warn"
                        size="small"
                        outlined
                        :loading="saving"
                        @click="returnLegal"
                      />
                    </div>
                    <Button
                      v-if="can('kontrak_tutup_simple') && canTutupSimpleUi"
                      label="Tutup kontrak (SPK)"
                      icon="pi pi-check-circle"
                      severity="success"
                      size="small"
                      class="mt-2"
                      :loading="saving"
                      @click="tutupSimpleKontrak"
                    />
                  <Button
                      label="Buka Berita Acara"
                      icon="pi pi-external-link"
                      size="small"
                      severity="secondary"
                      outlined
                      class="mt-2 ml-2"
                      @click="openBastModule"
                    />
                  </TabPanel>

                  <TabPanel value="versi">
                    <div v-if="can('kontrak_versi_add')" class="ek-form-grid">
                      <div class="ek-field">
                        <label>Tipe</label>
                        <Select
                          v-model="versiForm.contract_version_tipe"
                          :options="versiTipeOptions"
                          option-label="label"
                          option-value="value"
                          class="w-full"
                        />
                      </div>
                      <div class="ek-field">
                        <label>URL dokumen</label>
                        <InputText v-model="versiForm.contract_version_url" class="w-full" />
                      </div>
                      <div class="ek-actions">
                        <Button
                          label="Tambah versi"
                          icon="pi pi-plus"
                          size="small"
                          :loading="saving"
                          @click="addVersi"
                        />
                      </div>
                    </div>
                    <AppTable :items="detail.versi || []" data-key="contract_version_id" :fill-viewport="false">
                      <template #empty>
                        <p class="ek-muted">Belum ada versi dokumen.</p>
                      </template>
                      <Column field="contract_version_nomor" header="#" style="width: 3rem" />
                      <Column field="contract_version_tipe" header="Tipe" />
                      <Column field="contract_version_url" header="URL" />
                    </AppTable>
                  </TabPanel>

                  <TabPanel value="po">
                    <Message severity="info" class="mb-2" :closable="false">
                      Term of Payment (ToP) diisi sebagai JSON. Hanya tim pengadaan yang boleh mengubah ToP.
                    </Message>
                    <div v-if="can('po_spk_upsert')" class="ek-form-grid">
                      <div class="ek-field">
                        <label>Nominal</label>
                        <InputNumber
                          v-model="poForm.po_spk_nominal"
                          class="w-full"
                          :min-fraction-digits="0"
                          :max-fraction-digits="2"
                        />
                      </div>
                      <div class="ek-field">
                        <label>Status</label>
                        <Select
                          v-model="poForm.po_spk_status"
                          :options="poStatusOptions"
                          option-label="label"
                          option-value="value"
                          class="w-full"
                        />
                      </div>
                      <div class="ek-field" style="grid-column: 1 / -1">
                        <label>Ruang lingkup</label>
                        <Textarea v-model="poForm.po_spk_ruang_lingkup" rows="2" class="w-full" />
                      </div>
                      <div class="ek-field" style="grid-column: 1 / -1">
                        <label>ToP (JSON)</label>
                        <Textarea v-model="poForm.po_spk_termin_json" rows="4" class="w-full" />
                      </div>
                      <div class="ek-actions">
                        <Button
                          label="Simpan PO/SPK"
                          icon="pi pi-save"
                          size="small"
                          :loading="saving"
                          @click="savePoSpk"
                        />
                      </div>
                    </div>
                    <p v-else class="ek-muted">Tidak ada izin mengubah PO/SPK.</p>
                  </TabPanel>

                  <TabPanel value="agreement">
                    <Message v-if="isPolaC" severity="secondary" class="mb-2" :closable="false">
                      Agreement opsional pada pola SPK sederhana.
                    </Message>
                    <div v-if="can('agreement_upsert')" class="ek-form-grid">
                      <div class="ek-field" style="grid-column: 1 / -1">
                        <label>URL Agreement</label>
                        <InputText v-model="agreementForm.agreement_url" class="w-full" />
                      </div>
                      <div class="ek-field">
                        <label>Tanggal tanda tangan</label>
                        <DatePicker
                          v-model="agreementForm.agreement_tanggal_tanda_tangan"
                          date-format="yy-mm-dd"
                          show-icon
                          class="w-full"
                        />
                      </div>
                      <div class="ek-actions">
                        <Button
                          label="Simpan Agreement"
                          icon="pi pi-save"
                          size="small"
                          :loading="saving"
                          @click="saveAgreement"
                        />
                      </div>
                    </div>
                    <p v-else class="ek-muted">Tidak ada izin mengubah Agreement.</p>
                  </TabPanel>

                  <TabPanel v-if="isPolaA" value="legal">
                    <div v-if="legalRecord" class="ek-meta mb-2">
                      <Tag
                        :value="legalRecord.contract_legal_status"
                        :severity="legalSeverity(legalRecord.contract_legal_status)"
                      />
                    </div>
                    <p v-if="legalRecord?.contract_legal_tanggal" class="ek-muted">
                      Tanggal handoff: {{ dt(legalRecord.contract_legal_tanggal) }}
                    </p>
                    <p v-if="legalRecord?.contract_legal_alasan_kembali" class="ek-muted">
                      Alasan kembali: {{ legalRecord.contract_legal_alasan_kembali }}
                    </p>
                    <div v-if="can('kontrak_handoff_legal')" class="ek-form-grid mt-2">
                      <div class="ek-field">
                        <label>Tanggal handoff</label>
                        <DatePicker
                          v-model="legalForm.contract_legal_tanggal"
                          date-format="yy-mm-dd"
                          show-icon
                          class="w-full"
                        />
                      </div>
                      <div class="ek-actions">
                        <Button
                          v-if="canHandoffUi"
                          label="Handoff ke Legal"
                          icon="pi pi-send"
                          size="small"
                          :loading="saving"
                          @click="handoffLegal"
                        />
                      </div>
                    </div>
                    <div v-if="can('kontrak_return_legal') && canReturnUi" class="ek-form-grid mt-2">
                      <div class="ek-field" style="grid-column: 1 / -1">
                        <label>Alasan pengembalian</label>
                        <Textarea
                          v-model="legalForm.contract_legal_alasan_kembali"
                          rows="3"
                          class="w-full"
                        />
                      </div>
                      <div class="ek-actions">
                        <Button
                          label="Kembalikan ke pengadaan"
                          icon="pi pi-replay"
                          severity="warn"
                          size="small"
                          outlined
                          :loading="saving"
                          @click="returnLegal"
                        />
                      </div>
                    </div>
                  </TabPanel>

                  <TabPanel value="kickoff">
                    <div v-if="can('kick_off_upsert')" class="ek-form-grid">
                      <div class="ek-field">
                        <label>Jadwal Kick Off</label>
                        <DatePicker
                          v-model="kickOffForm.kick_off_jadwal"
                          show-time
                          hour-format="24"
                          show-icon
                          class="w-full"
                        />
                      </div>
                      <div class="ek-field" style="grid-column: 1 / -1">
                        <label>URL notulen</label>
                        <InputText v-model="kickOffForm.kick_off_notulen_url" class="w-full" />
                      </div>
                      <div class="ek-actions">
                        <Button
                          label="Simpan Kick Off"
                          icon="pi pi-save"
                          size="small"
                          :loading="saving"
                          @click="saveKickOff"
                        />
                        <Button
                          v-if="can('kontrak_tte_sign')"
                          label="TTE kontrak"
                          icon="pi pi-pencil"
                          size="small"
                          severity="secondary"
                          outlined
                          :loading="saving"
                          @click="signTte"
                        />
                      </div>
                    </div>
                    <p v-else class="ek-muted">Tidak ada izin mengubah Kick Off.</p>
                    <p v-if="kickOffRecord?.kick_off_jadwal" class="ek-muted mt-2">
                      Jadwal tersimpan: {{ dt(kickOffRecord.kick_off_jadwal) }}
                    </p>
                  </TabPanel>
                </TabPanels>
              </Tabs>
      </section>
    </div>

    <AppModalDialog
      v-model:visible="showCreate"
      variant="primary"
      icon="pi pi-plus"
      title="Buat kontrak"
      subtitle="Dari paket yang pemenangnya sudah ditetapkan"
      size="md"
    >
      <div class="ek-form-grid">
        <div class="ek-field" style="grid-column: 1 / -1">
          <label for="ek-paket-insert">Paket siap kontrak</label>
          <Select
            id="ek-paket-insert"
            v-model="insertPaketId"
            :options="paketOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih paket"
            filter
            show-clear
            class="w-full"
          />
        </div>
        <div class="ek-field">
          <label for="ek-nomor">Nomor</label>
          <InputText id="ek-nomor" v-model="insertForm.contract_nomor" class="w-full" />
        </div>
        <div class="ek-field">
          <label for="ek-nilai">Nilai</label>
          <InputNumber id="ek-nilai" v-model="insertForm.contract_nilai" class="w-full" :min-fraction-digits="0" :max-fraction-digits="2" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showCreate = false" />
        <Button label="Buat kontrak" icon="pi pi-check" :loading="saving" :disabled="!insertPaketId" @click="createKontrak" />
      </template>
    </AppModalDialog>
  </div>
</template>
