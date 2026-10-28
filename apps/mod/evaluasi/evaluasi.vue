<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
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
import { useActorWorkContext } from '@/composables/useActorWorkContext';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './evaluasi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'evaluasi';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency, formatDate } = useUtils();
const {
  workContextReady,
  workContextError,
  loadJabatanOptions,
  withWorkContext,
} = useActorWorkContext(MODULE_ID);

/** Panggil API modul dengan konteks jabatan aktif. */
function callModule(option, action, data = {}) {
  return module(MODULE_ID, option, action, withWorkContext(data));
}

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(false);
/** Tab aktif: skor | hasil | negosiasi | mpv | fppmkl | sanggah. */
const activeTab = ref('skor');
/** Opsi paket picklist. */
const paketOptions = ref([]);
/** Paket terpilih. */
/** Payload dari pembuka (mis. Detail Paket): paket yang langsung dipilih. */
const props = defineProps({
  payload: { type: Object, default: null },
});
const selectedPaketId = ref(props.payload?.paket_id ?? null);
/** Meta skor (komponen, formula, vendors). */
const skorMeta = ref(null);
/** Baris skor. */
const skorRows = ref([]);
/** Baris hasil ranking. */
const hasilRows = ref([]);
/** Baris negosiasi. */
const negosiasiRows = ref([]);
/** Baris MPV. */
const mpvRows = ref([]);
/** Baris FPPMKL. */
const fppmklRows = ref([]);
/** Baris sanggah. */
const sanggahRows = ref([]);
/** Saving flag. */
const saving = ref(false);
/** Dialog skor. */
const showSkorForm = ref(false);
/** Dialog negosiasi. */
const showNegoForm = ref(false);
/** Dialog MPV. */
const showMpvForm = ref(false);
/** Dialog FPPMKL. */
const showFppmklForm = ref(false);
/** Dialog sanggah. */
const showSanggahForm = ref(false);
/** Dialog BA. */
const showBaForm = ref(false);

/** Form skor manual. */
const skorForm = reactive({
  vendor_id: null,
  evaluasi_metode_komponen_id: null,
  evaluasi_skor_nilai: null,
});

/** Form negosiasi. */
const negoForm = reactive({
  negosiasi_id: null,
  vendor_id: null,
  negosiasi_ronde: 1,
  negosiasi_penawaran: null,
  negosiasi_tawar_balik: null,
  negosiasi_harga_akhir: null,
});

/** Form BA. */
const baForm = reactive({
  negosiasi_id: null,
  negosiasi_ba_url: '',
});

/** Form MPV. */
const mpvForm = reactive({
  mpv_id: null,
  vendor_id: null,
  mpv_skor_total: null,
  mpv_status: 'draft',
});

/** Form FPPMKL. */
const fppmklForm = reactive({
  fppmkl_id: null,
  vendor_id: null,
  fppmkl_skor_total: null,
  fppmkl_status: 'draft',
});

/** Form sanggah. */
const sanggahForm = reactive({
  sanggah_id: null,
  vendor_id: null,
  sanggah_alasan: '',
  sanggah_status: 'diajukan',
  sanggah_tindak_lanjut: '',
});

/** Opsi status sanggah. */
const sanggahStatusOptions = [
  { label: 'Diajukan', value: 'diajukan' },
  { label: 'Diproses', value: 'diproses' },
  { label: 'Ditolak', value: 'ditolak' },
  { label: 'Diterima', value: 'diterima' },
];

/** Opsi status MPV/FPPMKL. */
const penilaianStatusOptions = [
  { label: 'Draft', value: 'draft' },
  { label: 'Submitted', value: 'submitted' },
  { label: 'Final', value: 'final' },
];

/** Label formula aktif. */
const formulaLabel = computed(() => {
  const m = skorMeta.value;
  if (!m?.formula_kode) return '—';
  return m.formula_nama ? `${m.formula_nama} (${m.formula_kode})` : m.formula_kode;
});

/** Komponen yang boleh diisi manual. */
const komponenManualOptions = computed(() => {
  const list = skorMeta.value?.komponen ?? [];
  return list
    .filter((k) => k.evaluasi_metode_komponen_sumber !== 'harga_otomatis')
    .map((k) => ({
      label: `${k.evaluasi_metode_komponen_nama} (${k.evaluasi_metode_komponen_tipe})`,
      value: k.evaluasi_metode_komponen_id,
    }));
});

/** Opsi vendor dari meta skor. */
const vendorOptions = computed(() =>
  (skorMeta.value?.vendors ?? []).map((v) => ({
    label: v.vendor_nama || v.vendor_id,
    value: v.vendor_id,
  })),
);

/** Severity status negosiasi. */
const negoSeverity = {
  draft: 'secondary',
  pending_ba: 'warn',
  approved: 'success',
  rejected: 'danger',
};

/** Severity status sanggah. */
const sanggahSeverity = {
  diajukan: 'warn',
  diproses: 'info',
  ditolak: 'danger',
  diterima: 'success',
};

/** Severity status MPV/FPPMKL. */
const penilaianSeverity = {
  draft: 'secondary',
  submitted: 'warn',
  final: 'success',
};

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Format uang. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Format tanggal. */
function dt(val) {
  if (!val) return '—';
  try {
    return formatDate(val);
  } catch {
    return String(val);
  }
}

/** Muat picklist paket. */
async function loadPaketPicklist() {
  if (!can('evaluasi_paket_picklist') && !can('data_list')) {
    paketOptions.value = [];
    return;
  }
  try {
    const res = await callModule( 'evaluasi', 'paket_picklist', {});
    paketOptions.value = unwrapList(res.result).map((p) => ({
      label: `${p.paket_judul || 'Paket'} (${p.evaluasi_metode_nama || 'metode'})`,
      value: p.paket_id,
    }));
  } catch (e) {
    paketOptions.value = [];
    if (!pageError.value) {
      pageError.value = formatUserFacingError(e);
    }
  }
}

/** Muat skor + meta. */
async function loadSkor() {
  if (!selectedPaketId.value || !can('evaluasi_skor_list')) {
    skorMeta.value = null;
    skorRows.value = [];
    return;
  }
  const res = await callModule( 'evaluasi_skor', 'list', {
    paket_id: selectedPaketId.value,
  });
  const payload = res.result?.result ?? res.result;
  if (payload && !Array.isArray(payload) && Array.isArray(payload.skor)) {
    skorMeta.value = payload;
    skorRows.value = payload.skor;
  } else {
    skorMeta.value = null;
    skorRows.value = unwrapList(payload);
  }
}

/** Muat hasil ranking. */
async function loadHasil() {
  if (!selectedPaketId.value || !can('evaluasi_hasil_get')) {
    hasilRows.value = [];
    return;
  }
  const res = await callModule( 'evaluasi_hasil', 'get', {
    paket_id: selectedPaketId.value,
  });
  hasilRows.value = unwrapList(res.result);
}

/** Muat negosiasi. */
async function loadNegosiasi() {
  if (!selectedPaketId.value || !can('negosiasi_list')) {
    negosiasiRows.value = [];
    return;
  }
  const res = await callModule( 'negosiasi', 'list', {
    paket_id: selectedPaketId.value,
  });
  negosiasiRows.value = unwrapList(res.result);
}

/** Muat sanggah. */
async function loadSanggah() {
  if (!selectedPaketId.value || !can('sanggah_list')) {
    sanggahRows.value = [];
    return;
  }
  const res = await callModule( 'sanggah', 'list', {
    paket_id: selectedPaketId.value,
  });
  sanggahRows.value = unwrapList(res.result);
}

/** Muat MPV. */
async function loadMpv() {
  if (!selectedPaketId.value || !can('mpv_list')) {
    mpvRows.value = [];
    return;
  }
  const res = await callModule( 'mpv', 'list', {
    paket_id: selectedPaketId.value,
  });
  mpvRows.value = unwrapList(res.result);
}

/** Muat FPPMKL. */
async function loadFppmkl() {
  if (!selectedPaketId.value || !can('fppmkl_list')) {
    fppmklRows.value = [];
    return;
  }
  const res = await callModule( 'fppmkl', 'list', {
    paket_id: selectedPaketId.value,
  });
  fppmklRows.value = unwrapList(res.result);
}

/** Muat data paket terpilih. */
async function loadPaketData() {
  if (!selectedPaketId.value) {
    skorMeta.value = null;
    skorRows.value = [];
    hasilRows.value = [];
    negosiasiRows.value = [];
    mpvRows.value = [];
    fppmklRows.value = [];
    sanggahRows.value = [];
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    await Promise.all([loadSkor(), loadHasil(), loadNegosiasi(), loadMpv(), loadFppmkl(), loadSanggah()]);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Boot halaman. */
async function boot() {
  await loadJabatanOptions();
  if (!workContextReady.value) {
    pageError.value = workContextError.value || 'Pilih jabatan aktif terlebih dahulu.';
    return;
  }
  pageError.value = '';
  loading.value = true;
  try {
    await loadPaketPicklist();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
  // Paket sudah dipilih dari pembuka (Detail Paket): watcher tidak terpicu, muat langsung.
  if (selectedPaketId.value) await loadPaketData();
}

/** Buka form skor. */
function openSkorForm() {
  skorForm.vendor_id = vendorOptions.value[0]?.value ?? null;
  skorForm.evaluasi_metode_komponen_id = komponenManualOptions.value[0]?.value ?? null;
  skorForm.evaluasi_skor_nilai = null;
  showSkorForm.value = true;
}

/** Simpan skor manual. */
async function saveSkor() {
  if (!can('evaluasi_skor_submit')) return;
  saving.value = true;
  try {
    await callModule( 'evaluasi_skor', 'submit', {
      paket_id: selectedPaketId.value,
      vendor_id: skorForm.vendor_id,
      evaluasi_metode_komponen_id: skorForm.evaluasi_metode_komponen_id,
      evaluasi_skor_nilai: skorForm.evaluasi_skor_nilai,
    });
    toast.success('Skor disimpan');
    showSkorForm.value = false;
    await loadSkor();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hitung hasil ranking. */
async function hitungHasil() {
  if (!can('evaluasi_hasil_hitung') || !selectedPaketId.value) return;
  const ok = await confirm(
    'Hitung hasil evaluasi?',
    'Snapshot ranking akan dihitung ulang dan menimpa hasil sebelumnya.',
  );
  if (!ok) return;
  saving.value = true;
  try {
    const res = await callModule( 'evaluasi_hasil', 'hitung', {
      paket_id: selectedPaketId.value,
    });
    toast.success(res.message || 'Hasil dihitung');
    await Promise.all([loadHasil(), loadSkor()]);
    activeTab.value = 'hasil';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form negosiasi baru. */
function openNegoForm(row = null) {
  if (row) {
    negoForm.negosiasi_id = row.negosiasi_id;
    negoForm.vendor_id = row.vendor_id;
    negoForm.negosiasi_ronde = row.negosiasi_ronde ?? 1;
    negoForm.negosiasi_penawaran = row.negosiasi_penawaran != null ? Number(row.negosiasi_penawaran) : null;
    negoForm.negosiasi_tawar_balik = row.negosiasi_tawar_balik != null ? Number(row.negosiasi_tawar_balik) : null;
    negoForm.negosiasi_harga_akhir = row.negosiasi_harga_akhir != null ? Number(row.negosiasi_harga_akhir) : null;
  } else {
    negoForm.negosiasi_id = null;
    negoForm.vendor_id = vendorOptions.value[0]?.value ?? null;
    negoForm.negosiasi_ronde = 1;
    negoForm.negosiasi_penawaran = null;
    negoForm.negosiasi_tawar_balik = null;
    negoForm.negosiasi_harga_akhir = null;
  }
  showNegoForm.value = true;
}

/** Simpan negosiasi. */
async function saveNego() {
  if (!can('negosiasi_upsert')) return;
  saving.value = true;
  try {
    await callModule( 'negosiasi', 'upsert', {
      paket_id: selectedPaketId.value,
      negosiasi_id: negoForm.negosiasi_id,
      vendor_id: negoForm.vendor_id,
      negosiasi_ronde: negoForm.negosiasi_ronde,
      negosiasi_penawaran: negoForm.negosiasi_penawaran,
      negosiasi_tawar_balik: negoForm.negosiasi_tawar_balik,
      negosiasi_harga_akhir: negoForm.negosiasi_harga_akhir,
    });
    toast.success('Negosiasi disimpan');
    showNegoForm.value = false;
    await loadNegosiasi();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form BA. */
function openBaForm(row) {
  baForm.negosiasi_id = row.negosiasi_id;
  baForm.negosiasi_ba_url = row.negosiasi_ba_url || '';
  showBaForm.value = true;
}

/** Submit BA. */
async function saveBa() {
  if (!can('negosiasi_submit_ba')) return;
  saving.value = true;
  try {
    const res = await callModule( 'negosiasi', 'submit_ba', {
      negosiasi_id: baForm.negosiasi_id,
      negosiasi_ba_url: baForm.negosiasi_ba_url,
    });
    toast.success(res.message || 'BA disimpan');
    showBaForm.value = false;
    await loadNegosiasi();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form MPV. */
function openMpvForm(row = null) {
  if (row) {
    mpvForm.mpv_id = row.mpv_id;
    mpvForm.vendor_id = row.vendor_id;
    mpvForm.mpv_skor_total = row.mpv_skor_total != null ? Number(row.mpv_skor_total) : null;
    mpvForm.mpv_status = row.mpv_status || 'draft';
  } else {
    mpvForm.mpv_id = null;
    mpvForm.vendor_id = vendorOptions.value[0]?.value ?? null;
    mpvForm.mpv_skor_total = null;
    mpvForm.mpv_status = 'draft';
  }
  showMpvForm.value = true;
}

/** Simpan MPV. */
async function saveMpv() {
  if (!can('mpv_upsert')) return;
  saving.value = true;
  try {
    await callModule( 'mpv', 'upsert', {
      paket_id: selectedPaketId.value,
      mpv_id: mpvForm.mpv_id,
      vendor_id: mpvForm.vendor_id,
      mpv_skor_total: mpvForm.mpv_skor_total,
      mpv_status: mpvForm.mpv_status,
    });
    toast.success('MPV disimpan');
    showMpvForm.value = false;
    await loadMpv();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form FPPMKL. */
function openFppmklForm(row = null) {
  if (row) {
    fppmklForm.fppmkl_id = row.fppmkl_id;
    fppmklForm.vendor_id = row.vendor_id;
    fppmklForm.fppmkl_skor_total = row.fppmkl_skor_total != null ? Number(row.fppmkl_skor_total) : null;
    fppmklForm.fppmkl_status = row.fppmkl_status || 'draft';
  } else {
    fppmklForm.fppmkl_id = null;
    fppmklForm.vendor_id = vendorOptions.value[0]?.value ?? null;
    fppmklForm.fppmkl_skor_total = null;
    fppmklForm.fppmkl_status = 'draft';
  }
  showFppmklForm.value = true;
}

/** Simpan FPPMKL. */
async function saveFppmkl() {
  if (!can('fppmkl_upsert')) return;
  saving.value = true;
  try {
    await callModule( 'fppmkl', 'upsert', {
      paket_id: selectedPaketId.value,
      fppmkl_id: fppmklForm.fppmkl_id,
      vendor_id: fppmklForm.vendor_id,
      fppmkl_skor_total: fppmklForm.fppmkl_skor_total,
      fppmkl_status: fppmklForm.fppmkl_status,
    });
    toast.success('FPPMKL disimpan');
    showFppmklForm.value = false;
    await loadFppmkl();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Ringkas teks panjang untuk tabel. */
function excerpt(text, max = 80) {
  const s = String(text ?? '').trim();
  if (s.length <= max) return s || '—';
  return `${s.slice(0, max)}…`;
}

/** Buka form sanggah. */
function openSanggahForm(row = null) {
  if (row) {
    sanggahForm.sanggah_id = row.sanggah_id;
    sanggahForm.vendor_id = row.vendor_id;
    sanggahForm.sanggah_alasan = row.sanggah_alasan || '';
    sanggahForm.sanggah_status = row.sanggah_status || 'diajukan';
    sanggahForm.sanggah_tindak_lanjut = row.sanggah_tindak_lanjut || '';
  } else {
    sanggahForm.sanggah_id = null;
    sanggahForm.vendor_id = vendorOptions.value[0]?.value ?? null;
    sanggahForm.sanggah_alasan = '';
    sanggahForm.sanggah_status = 'diajukan';
    sanggahForm.sanggah_tindak_lanjut = '';
  }
  showSanggahForm.value = true;
}

/** Simpan sanggah. */
async function saveSanggah() {
  if (!can('sanggah_upsert')) return;
  saving.value = true;
  try {
    await callModule( 'sanggah', 'upsert', {
      paket_id: selectedPaketId.value,
      sanggah_id: sanggahForm.sanggah_id,
      vendor_id: sanggahForm.vendor_id,
      sanggah_alasan: sanggahForm.sanggah_alasan,
      sanggah_status: sanggahForm.sanggah_status,
      sanggah_tindak_lanjut: sanggahForm.sanggah_tindak_lanjut,
    });
    toast.success('Sanggah disimpan');
    showSanggahForm.value = false;
    await loadSanggah();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

watch(selectedPaketId, () => {
  loadPaketData();
});

onMounted(boot);
</script>

<template>
  <div class="module-evaluasi">
    <EprocDomainCard
      title="Evaluasi & Ranking"
      description="Skor manual, hitung formula, snapshot hasil, negosiasi + BA, MPV/FPPMKL, dan sanggah."
      icon="ti ti-chart-bar"
    >
      <template #actions>
        <Button
          v-if="can('evaluasi_hasil_hitung') && selectedPaketId"
          label="Hitung hasil"
          icon="pi pi-calculator"
          :loading="saving"
          @click="hitungHasil"
        />
      </template>

      <AppPageAlert v-if="pageError" :message="pageError" class="mb-3" />

        <div class="ee-toolbar">
          <div class="ee-field" style="min-width: 22rem; flex: 1">
            <label for="ee-paket">Paket</label>
            <Select
              id="ee-paket"
              v-model="selectedPaketId"
              :options="paketOptions"
              option-label="label"
              option-value="value"
              placeholder="Pilih paket"
              filter
              show-clear
              class="w-full"
              :loading="loading"
            />
          </div>
        </div>

        <template v-if="selectedPaketId">
          <div class="ee-meta">
            <Tag
              v-if="skorMeta?.evaluasi_metode_nama"
              :value="skorMeta.evaluasi_metode_nama"
              severity="info"
            />
            <Tag :value="formulaLabel" severity="secondary" />
          </div>

          <Tabs v-model:value="activeTab">
            <TabList>
              <Tab value="skor">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-list" aria-hidden="true" />
                  Skor
                </span>
              </Tab>
              <Tab value="hasil">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-chart-bar" aria-hidden="true" />
                  Hasil
                </span>
              </Tab>
              <Tab value="negosiasi">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-comments" aria-hidden="true" />
                  Negosiasi
                </span>
              </Tab>
              <Tab v-if="can('mpv_list')" value="mpv">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-table" aria-hidden="true" />
                  MPV
                </span>
              </Tab>
              <Tab v-if="can('fppmkl_list')" value="fppmkl">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-check-square" aria-hidden="true" />
                  FPPMKL
                </span>
              </Tab>
              <Tab v-if="can('sanggah_list')" value="sanggah">
                <span class="inline-flex align-items-center gap-2">
                  <i class="pi pi-exclamation-circle" aria-hidden="true" />
                  Sanggah
                </span>
              </Tab>
            </TabList>
            <TabPanels>
              <TabPanel value="skor">
                <div class="flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                  <p class="ee-muted m-0">
                    Komponen <code>harga_otomatis</code> dihitung sistem saat hitung hasil.
                  </p>
                  <Button
                    v-if="can('evaluasi_skor_submit')"
                    label="Input skor"
                    icon="pi pi-plus"
                    size="small"
                    @click="openSkorForm"
                  />
                </div>

                <AppTable
                  :items="skorRows"
                  :loading="loading"
                  data-key="evaluasi_skor_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ee-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada skor manual untuk paket ini.</p>
                    </div>
                  </template>
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="evaluasi_metode_komponen_nama" header="Komponen" />
                  <Column field="evaluasi_metode_komponen_tipe" header="Tipe" style="width: 7rem" />
                  <Column field="evaluasi_metode_komponen_sumber" header="Sumber" style="width: 8rem" />
                  <Column field="evaluasi_skor_nilai" header="Nilai" style="width: 6rem" />
                </AppTable>

                <Message
                  v-if="(skorMeta?.komponen || []).some((k) => k.evaluasi_metode_komponen_sumber === 'harga_otomatis')"
                  severity="info"
                  class="mt-3"
                  :closable="false"
                >
                  Ada komponen harga otomatis — skornya diisi sistem dari penawaran unsealed.
                </Message>
              </TabPanel>

              <TabPanel value="hasil">
                <AppTable
                  :items="hasilRows"
                  :loading="loading"
                  data-key="evaluasi_hasil_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ee-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada hasil. Jalankan Hitung hasil setelah skor siap.</p>
                    </div>
                  </template>
                  <Column field="evaluasi_hasil_rank" header="Rank" style="width: 5rem" />
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="evaluasi_hasil_nilai_akhir" header="Nilai akhir" style="width: 9rem">
                    <template #body="{ data }">
                      {{ data.evaluasi_hasil_nilai_akhir }}
                    </template>
                  </Column>
                  <Column field="evaluasi_hasil_dihitung_pada" header="Dihitung" style="width: 10rem">
                    <template #body="{ data }">
                      {{ dt(data.evaluasi_hasil_dihitung_pada) }}
                    </template>
                  </Column>
                </AppTable>
              </TabPanel>

              <TabPanel value="negosiasi">
                <div class="flex justify-content-end mb-3">
                  <Button
                    v-if="can('negosiasi_upsert')"
                    label="Tambah negosiasi"
                    icon="pi pi-plus"
                    size="small"
                    @click="openNegoForm()"
                  />
                </div>
                <AppTable
                  :items="negosiasiRows"
                  :loading="loading"
                  data-key="negosiasi_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ee-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada ronde negosiasi.</p>
                    </div>
                  </template>
                  <Column field="negosiasi_ronde" header="Ronde" style="width: 5rem" />
                  <Column field="vendor_nama" header="Vendor" />
                  <Column header="Penawaran" style="width: 8rem">
                    <template #body="{ data }">{{ money(data.negosiasi_penawaran) }}</template>
                  </Column>
                  <Column header="Tawar-balik" style="width: 8rem">
                    <template #body="{ data }">{{ money(data.negosiasi_tawar_balik) }}</template>
                  </Column>
                  <Column header="Harga akhir" style="width: 8rem">
                    <template #body="{ data }">{{ money(data.negosiasi_harga_akhir) }}</template>
                  </Column>
                  <Column header="Status" style="width: 8rem">
                    <template #body="{ data }">
                      <Tag
                        :value="data.negosiasi_status_approval"
                        :severity="negoSeverity[data.negosiasi_status_approval] || 'secondary'"
                      />
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 12rem">
                    <template #body="{ data }">
                      <div class="flex gap-1 flex-wrap">
                        <Button
                          v-if="can('negosiasi_upsert')"
                          icon="pi pi-pencil"
                          text
                          rounded
                          size="small"
                          aria-label="Ubah"
                          @click="openNegoForm(data)"
                        />
                        <Button
                          v-if="can('negosiasi_submit_ba')"
                          icon="pi pi-file"
                          text
                          rounded
                          size="small"
                          aria-label="BA"
                          @click="openBaForm(data)"
                        />
                      </div>
                    </template>
                  </Column>
                </AppTable>
              </TabPanel>

              <TabPanel v-if="can('mpv_list')" value="mpv">
                <div class="flex justify-content-end mb-3">
                  <Button
                    v-if="can('mpv_upsert')"
                    label="Input MPV"
                    icon="pi pi-plus"
                    size="small"
                    @click="openMpvForm()"
                  />
                </div>
                <AppTable
                  :items="mpvRows"
                  :loading="loading"
                  data-key="mpv_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ee-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada penilaian MPV.</p>
                    </div>
                  </template>
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="mpv_skor_total" header="Skor total" style="width: 8rem" />
                  <Column header="Status" style="width: 8rem">
                    <template #body="{ data }">
                      <Tag
                        :value="data.mpv_status"
                        :severity="penilaianSeverity[data.mpv_status] || 'secondary'"
                      />
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 6rem">
                    <template #body="{ data }">
                      <Button
                        v-if="can('mpv_upsert')"
                        icon="pi pi-pencil"
                        text
                        rounded
                        size="small"
                        aria-label="Ubah MPV"
                        @click="openMpvForm(data)"
                      />
                    </template>
                  </Column>
                </AppTable>
              </TabPanel>

              <TabPanel v-if="can('fppmkl_list')" value="fppmkl">
                <div class="flex justify-content-end mb-3">
                  <Button
                    v-if="can('fppmkl_upsert')"
                    label="Input FPPMKL"
                    icon="pi pi-plus"
                    size="small"
                    @click="openFppmklForm()"
                  />
                </div>
                <AppTable
                  :items="fppmklRows"
                  :loading="loading"
                  data-key="fppmkl_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ee-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada penilaian FPPMKL.</p>
                    </div>
                  </template>
                  <Column field="vendor_nama" header="Vendor" />
                  <Column field="fppmkl_skor_total" header="Skor total" style="width: 8rem" />
                  <Column header="Status" style="width: 8rem">
                    <template #body="{ data }">
                      <Tag
                        :value="data.fppmkl_status"
                        :severity="penilaianSeverity[data.fppmkl_status] || 'secondary'"
                      />
                    </template>
                  </Column>
                  <Column header="Aksi" style="width: 6rem">
                    <template #body="{ data }">
                      <Button
                        v-if="can('fppmkl_upsert')"
                        icon="pi pi-pencil"
                        text
                        rounded
                        size="small"
                        aria-label="Ubah FPPMKL"
                        @click="openFppmklForm(data)"
                      />
                    </template>
                  </Column>
                </AppTable>
              </TabPanel>

              <TabPanel v-if="can('sanggah_list')" value="sanggah">
                <div class="flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                  <p class="ee-muted m-0">
                    Sanggahan vendor setelah pengumuman; panitia memproses status dan tindak lanjut.
                  </p>
                  <Button
                    v-if="can('sanggah_upsert')"
                    label="Ajukan sanggah"
                    icon="pi pi-plus"
                    size="small"
                    @click="openSanggahForm()"
                  />
                </div>
                <AppTable
                  :items="sanggahRows"
                  :loading="loading"
                  data-key="sanggah_id"
                  :fill-viewport="false"
                >
                  <template #empty>
                    <div class="ee-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada sanggah untuk paket ini.</p>
                    </div>
                  </template>
                  <Column field="vendor_nama" header="Vendor" />
                  <Column header="Alasan">
                    <template #body="{ data }">{{ excerpt(data.sanggah_alasan) }}</template>
                  </Column>
                  <Column header="Status" style="width: 8rem">
                    <template #body="{ data }">
                      <Tag
                        :value="data.sanggah_status"
                        :severity="sanggahSeverity[data.sanggah_status] || 'secondary'"
                      />
                    </template>
                  </Column>
                  <Column header="Tindak lanjut">
                    <template #body="{ data }">{{ excerpt(data.sanggah_tindak_lanjut) }}</template>
                  </Column>
                  <Column header="Diperbarui" style="width: 10rem">
                    <template #body="{ data }">{{ dt(data.updated_at) }}</template>
                  </Column>
                  <Column header="Aksi" style="width: 6rem">
                    <template #body="{ data }">
                      <Button
                        v-if="can('sanggah_upsert')"
                        icon="pi pi-pencil"
                        text
                        rounded
                        size="small"
                        aria-label="Ubah sanggah"
                        @click="openSanggahForm(data)"
                      />
                    </template>
                  </Column>
                </AppTable>
              </TabPanel>
            </TabPanels>
          </Tabs>
        </template>

        <div v-else class="ee-empty">
          <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
          <p>Pilih paket untuk mulai evaluasi.</p>
        </div>
    </EprocDomainCard>

    <AppModalDialog
      v-model:visible="showSkorForm"
      variant="primary"
      icon="pi pi-pencil"
      title="Input skor manual"
      subtitle="Komponen harga otomatis tidak bisa diisi di sini"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field">
          <label>Vendor</label>
          <Select
            v-model="skorForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih vendor"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Komponen</label>
          <Select
            v-model="skorForm.evaluasi_metode_komponen_id"
            :options="komponenManualOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih komponen"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Nilai skor</label>
          <InputNumber v-model="skorForm.evaluasi_skor_nilai" :min="0" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSkorForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveSkor" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showNegoForm"
      variant="primary"
      icon="pi pi-comments"
      title="Negosiasi"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field">
          <label>Vendor</label>
          <Select
            v-model="negoForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            :disabled="!!negoForm.negosiasi_id"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Ronde</label>
          <InputNumber v-model="negoForm.negosiasi_ronde" :min="1" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Penawaran</label>
          <InputNumber v-model="negoForm.negosiasi_penawaran" :min="0" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Tawar-balik</label>
          <InputNumber v-model="negoForm.negosiasi_tawar_balik" :min="0" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Harga akhir</label>
          <InputNumber v-model="negoForm.negosiasi_harga_akhir" :min="0" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showNegoForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveNego" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showBaForm"
      variant="info"
      icon="pi pi-file"
      title="Berita acara negosiasi"
      size="md"
    >
      <div class="ee-field">
        <label for="ee-ba-url">URL BA</label>
        <InputText id="ee-ba-url" v-model="baForm.negosiasi_ba_url" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBaForm = false" />
        <Button label="Simpan BA" :loading="saving" @click="saveBa" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showMpvForm"
      variant="primary"
      icon="pi pi-table"
      title="Matriks Penilaian Vendor (MPV)"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field">
          <label>Vendor</label>
          <Select
            v-model="mpvForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            :disabled="!!mpvForm.mpv_id"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Skor total</label>
          <InputNumber v-model="mpvForm.mpv_skor_total" :min="0" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Status</label>
          <Select
            v-model="mpvForm.mpv_status"
            :options="penilaianStatusOptions"
            option-label="label"
            option-value="value"
            class="w-full"
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showMpvForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveMpv" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showFppmklForm"
      variant="primary"
      icon="pi pi-check-square"
      title="FPPMKL"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field">
          <label>Vendor</label>
          <Select
            v-model="fppmklForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            :disabled="!!fppmklForm.fppmkl_id"
            class="w-full"
          />
        </div>
        <div class="ee-field">
          <label>Skor total</label>
          <InputNumber v-model="fppmklForm.fppmkl_skor_total" :min="0" class="w-full" />
        </div>
        <div class="ee-field">
          <label>Status</label>
          <Select
            v-model="fppmklForm.fppmkl_status"
            :options="penilaianStatusOptions"
            option-label="label"
            option-value="value"
            class="w-full"
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showFppmklForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveFppmkl" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showSanggahForm"
      variant="primary"
      icon="pi pi-exclamation-circle"
      :title="sanggahForm.sanggah_id ? 'Ubah sanggah' : 'Ajukan sanggah'"
      subtitle="Alasan wajib; panitia mengatur status dan tindak lanjut"
      size="form"
    >
      <div class="ee-form-grid">
        <div class="ee-field" style="grid-column: 1 / -1">
          <label>Vendor</label>
          <Select
            v-model="sanggahForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            :disabled="!!sanggahForm.sanggah_id"
            placeholder="Pilih vendor"
            class="w-full"
          />
        </div>
        <div class="ee-field" style="grid-column: 1 / -1">
          <label for="ee-sanggah-alasan">Alasan sanggah</label>
          <Textarea
            id="ee-sanggah-alasan"
            v-model="sanggahForm.sanggah_alasan"
            rows="4"
            class="w-full"
            auto-resize
          />
        </div>
        <div class="ee-field">
          <label>Status</label>
          <Select
            v-model="sanggahForm.sanggah_status"
            :options="sanggahStatusOptions"
            option-label="label"
            option-value="value"
            class="w-full"
          />
        </div>
        <div class="ee-field" style="grid-column: 1 / -1">
          <label for="ee-sanggah-tl">Tindak lanjut panitia</label>
          <Textarea
            id="ee-sanggah-tl"
            v-model="sanggahForm.sanggah_tindak_lanjut"
            rows="3"
            class="w-full"
            auto-resize
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSanggahForm = false" />
        <Button label="Simpan" :loading="saving" @click="saveSanggah" />
      </template>
    </AppModalDialog>
  </div>
</template>
