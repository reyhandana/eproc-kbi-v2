<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import './eproc-bidding.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'eproc-bidding';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate, formatCurrency } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, rows, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Mode tampilan: list | detail. */
const viewMode = ref('list');
/** Baris ronde (data_list). */
const rondeRows = ref([]);
/** Total ronde. */
const rondeTotal = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Ringkasan data_list. */
const summary = ref(null);
/** Filter tahap terpilih. */
const filterTahapId = ref(null);
/** Opsi tahap picklist. */
const tahapOptions = ref([]);
/** Opsi tipe ronde. */
const tipeOptions = ref([]);
/** Ronde terpilih (detail). */
const selectedRonde = ref(null);
/** List ronde pada tahap detail. */
const tahapRondeRows = ref([]);
/** Submission list. */
const submissionRows = ref([]);
/** Loading aksi detail. */
const detailLoading = ref(false);
/** Dialog konfigurasi ronde. */
const showRondeForm = ref(false);
/** Dialog filter peserta. */
const showPesertaForm = ref(false);
/** Dialog submit vendor. */
const showSubmitForm = ref(false);
/** Saving flag. */
const saving = ref(false);

/** Form konfigurasi ronde. */
const rondeForm = reactive({
  bidding_ronde_id: null,
  paket_tahap_id: null,
  bidding_ronde_urutan: 1,
  bidding_ronde_label: '',
  bidding_tipe_ronde_id: null,
  bidding_ronde_wajib_dokumen: false,
  bidding_ronde_wajib_harga: false,
  bidding_ronde_ceiling_otomatis: false,
  bidding_ronde_wajib_perbaikan_harga: false,
  bidding_ronde_mulai: null,
  bidding_ronde_selesai: null,
});

/** Form peserta. */
const pesertaForm = reactive({
  vendor_id: '',
  status: 'included',
});

/** Form submit vendor. */
const submitForm = reactive({
  harga: null,
  tkdn: null,
  dokumen_jenis: '',
  dokumen_url: '',
});

/** Role vendor own-data dari summary. */
const isVendorRole = computed(() => summary.value?.role === 'vendor');

/** Counts KPI. */
const counts = computed(() => summary.value?.counts ?? { draft: 0, ongoing: 0, closed: 0, total: 0 });

/** Severity Tag status ronde. */
const statusSeverity = {
  draft: 'secondary',
  ongoing: 'warn',
  closed: 'success',
};

/** Opsi status peserta. */
const pesertaStatusOptions = [
  { label: 'Included', value: 'included' },
  { label: 'Excluded', value: 'excluded' },
  { label: 'Withdrawn', value: 'withdrawn' },
];

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status ronde. */
function statusLabel(status) {
  const map = { draft: 'Draf', ongoing: 'Berjalan', closed: 'Ditutup' };
  return map[status] || status || '—';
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

/** Format uang. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Muat picklist tahap + tipe. */
async function loadPicklists() {
  try {
    if (can('bidding_paket_tahap_picklist')) {
      const res = await module(MODULE_ID, 'bidding', 'paket_tahap_picklist', {});
      tahapOptions.value = unwrapList(res.result).map((t) => ({
        label: `${t.paket_judul || 'Paket'} — ${t.tahap_nama || 'E-Bidding'} (${statusLabel(t.paket_tahap_status)})`,
        value: t.paket_tahap_id,
      }));
    }
  } catch {
    tahapOptions.value = [];
  }
  try {
    if (can('bidding_tipe_ronde_picklist')) {
      const res = await module(MODULE_ID, 'bidding_tipe_ronde', 'picklist', {});
      tipeOptions.value = unwrapList(res.result).map((t) => ({
        label: `${t.bidding_tipe_ronde_nama} (${t.bidding_tipe_ronde_kode})`,
        value: t.bidding_tipe_ronde_id,
      }));
    }
  } catch {
    tipeOptions.value = [];
  }
}

/** Muat ringkasan + list. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    await loadPicklists();
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat data_list. */
async function loadList() {
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / rows.value) + 1;
    const res = await module(MODULE_ID, 'data', 'list', {
      page,
      limit: rows.value,
      keyword: keyword.value || undefined,
      paket_tahap_id: filterTahapId.value || undefined,
    });
    // data_list: result = rows; summary di root (normalizeModuleHandlerResult)
    summary.value = res?.summary ?? res?.result?.summary ?? summary.value;
    if (Array.isArray(res?.result)) {
      rondeRows.value = res.result;
    } else {
      rondeRows.value = unwrapList(res?.result);
    }
    rondeTotal.value = Number(res?.total ?? rondeRows.value.length);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rondeRows.value = [];
    rondeTotal.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Cari. */
function onSearch() {
  first.value = 0;
  loadList();
}

/** Paginator. */
function onPage(e) {
  onPaginatorPage(e);
  loadList();
}

/** Buka detail ronde / tahap. */
async function openDetail(row) {
  selectedRonde.value = row;
  viewMode.value = 'detail';
  await refreshDetail();
}

/** Kembali ke list. */
function backToList() {
  viewMode.value = 'list';
  selectedRonde.value = null;
  tahapRondeRows.value = [];
  submissionRows.value = [];
  loadList();
}

/** Muat ronde tahap + submission. */
async function refreshDetail() {
  if (!selectedRonde.value?.paket_tahap_id) return;
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'list', {
      paket_tahap_id: selectedRonde.value.paket_tahap_id,
    });
    tahapRondeRows.value = unwrapList(res.result);
    const focusId = selectedRonde.value.bidding_ronde_id;
    const found = tahapRondeRows.value.find((r) => r.bidding_ronde_id === focusId);
    if (found) selectedRonde.value = found;
    await loadSubmissions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    detailLoading.value = false;
  }
}

/** Muat submission ronde terpilih. */
async function loadSubmissions() {
  if (!selectedRonde.value?.bidding_ronde_id || !can('bidding_submission_list')) {
    submissionRows.value = [];
    return;
  }
  try {
    const res = await module(MODULE_ID, 'bidding_submission', 'list', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
    });
    submissionRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    submissionRows.value = [];
  }
}

/** Reset form ronde. */
function resetRondeForm(base = {}) {
  rondeForm.bidding_ronde_id = base.bidding_ronde_id || null;
  rondeForm.paket_tahap_id = base.paket_tahap_id || filterTahapId.value || selectedRonde.value?.paket_tahap_id || null;
  rondeForm.bidding_ronde_urutan = Number(base.bidding_ronde_urutan || tahapRondeRows.value.length + 1 || 1);
  rondeForm.bidding_ronde_label = base.bidding_ronde_label || '';
  rondeForm.bidding_tipe_ronde_id = base.bidding_tipe_ronde_id || null;
  rondeForm.bidding_ronde_wajib_dokumen = Boolean(base.bidding_ronde_wajib_dokumen);
  rondeForm.bidding_ronde_wajib_harga = Boolean(base.bidding_ronde_wajib_harga);
  rondeForm.bidding_ronde_ceiling_otomatis = Boolean(base.bidding_ronde_ceiling_otomatis);
  rondeForm.bidding_ronde_wajib_perbaikan_harga = Boolean(base.bidding_ronde_wajib_perbaikan_harga);
  rondeForm.bidding_ronde_mulai = base.bidding_ronde_mulai ? new Date(base.bidding_ronde_mulai) : null;
  rondeForm.bidding_ronde_selesai = base.bidding_ronde_selesai ? new Date(base.bidding_ronde_selesai) : null;
}

/** Buka form tambah ronde. */
function openCreateRonde() {
  resetRondeForm({});
  showRondeForm.value = true;
}

/** Buka form edit ronde draft. */
function openEditRonde(row) {
  resetRondeForm(row);
  showRondeForm.value = true;
}

/** Simpan konfigurasi ronde. */
async function saveRonde() {
  if (!rondeForm.paket_tahap_id || !rondeForm.bidding_ronde_label || !rondeForm.bidding_tipe_ronde_id) {
    toast.warning('Lengkapi tahap, label, dan tipe ronde.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'konfigurasi', {
      bidding_ronde_id: rondeForm.bidding_ronde_id || undefined,
      paket_tahap_id: rondeForm.paket_tahap_id,
      bidding_ronde_urutan: rondeForm.bidding_ronde_urutan,
      bidding_ronde_label: rondeForm.bidding_ronde_label,
      bidding_tipe_ronde_id: rondeForm.bidding_tipe_ronde_id,
      bidding_ronde_wajib_dokumen: rondeForm.bidding_ronde_wajib_dokumen,
      bidding_ronde_wajib_harga: rondeForm.bidding_ronde_wajib_harga,
      bidding_ronde_ceiling_otomatis: rondeForm.bidding_ronde_ceiling_otomatis,
      bidding_ronde_wajib_perbaikan_harga: rondeForm.bidding_ronde_wajib_perbaikan_harga,
      bidding_ronde_mulai: rondeForm.bidding_ronde_mulai
        ? rondeForm.bidding_ronde_mulai.toISOString()
        : null,
      bidding_ronde_selesai: rondeForm.bidding_ronde_selesai
        ? rondeForm.bidding_ronde_selesai.toISOString()
        : null,
    });
    toast.success(res?.message || 'Ronde disimpan.');
    showRondeForm.value = false;
    if (viewMode.value === 'detail') {
      const row = res?.result?.result ?? res?.result;
      if (row?.bidding_ronde_id) selectedRonde.value = { ...selectedRonde.value, ...row };
      await refreshDetail();
    } else {
      await loadList();
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka ronde. */
async function bukaRonde(row) {
  const ok = await confirm({
    title: 'Buka ronde?',
    text: `Ronde "${row.bidding_ronde_label}" akan berstatus berjalan.`,
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'buka', {
      bidding_ronde_id: row.bidding_ronde_id,
    });
    toast.success(res?.message || 'Ronde dibuka.');
    selectedRonde.value = { ...row, ...(res?.result?.result ?? res?.result ?? {}) };
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Tutup ronde. */
async function tutupRonde(row) {
  const ok = await confirm({
    title: 'Tutup ronde?',
    text: `Ronde "${row.bidding_ronde_label}" akan ditutup. Submission siap di-unseal.`,
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde', 'tutup', {
      bidding_ronde_id: row.bidding_ronde_id,
    });
    toast.success(res?.message || 'Ronde ditutup.');
    selectedRonde.value = { ...row, ...(res?.result?.result ?? res?.result ?? {}) };
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form peserta. */
function openPesertaForm(row) {
  selectedRonde.value = row;
  pesertaForm.vendor_id = '';
  pesertaForm.status = 'included';
  showPesertaForm.value = true;
}

/** Simpan filter peserta. */
async function savePeserta() {
  if (!pesertaForm.vendor_id || !selectedRonde.value?.bidding_ronde_id) {
    toast.warning('vendor_id wajib.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_ronde_peserta', 'filter', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
      vendor_id: pesertaForm.vendor_id.trim(),
      status: pesertaForm.status,
    });
    toast.success(res?.message || 'Peserta disimpan.');
    showPesertaForm.value = false;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Unseal submission. */
async function unsealSubmissions() {
  if (!selectedRonde.value?.bidding_ronde_id) return;
  const ok = await confirm({
    title: 'Buka (unseal) submission?',
    text: 'Harga/TKDN yang disegel akan ditampilkan untuk panitia.',
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'bidding_submission', 'buka', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
    });
    toast.success(res?.message || 'Submission dibuka.');
    await loadSubmissions();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form submit vendor. */
function openSubmitForm(row) {
  selectedRonde.value = row;
  submitForm.harga = null;
  submitForm.tkdn = null;
  submitForm.dokumen_jenis = '';
  submitForm.dokumen_url = '';
  showSubmitForm.value = true;
}

/** Kirim submission vendor. */
async function saveSubmit() {
  if (!selectedRonde.value?.bidding_ronde_id) return;
  saving.value = true;
  try {
    const dokumen = [];
    if (submitForm.dokumen_jenis && submitForm.dokumen_url) {
      dokumen.push({ jenis: submitForm.dokumen_jenis, url: submitForm.dokumen_url });
    }
    const res = await module(MODULE_ID, 'bidding_submission', 'submit', {
      bidding_ronde_id: selectedRonde.value.bidding_ronde_id,
      harga: submitForm.harga,
      tkdn: submitForm.tkdn,
      dokumen,
    });
    toast.success(res?.message || 'Penawaran terkirim.');
    showSubmitForm.value = false;
    await refreshDetail();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

onMounted(boot);
</script>

<template>
  <div class="module-eproc-bidding fw-dialog-host">
    <AppPageAlert v-if="pageError" :message="pageError" class="mb-2" />

    <!-- LIST -->
    <div v-if="viewMode === 'list'" class="eb-shell">
      <div class="eb-shell-header">
        <div class="eb-shell-header-text">
          <h2 class="eb-title">E-Bidding</h2>
          <p class="eb-subtitle">
            Kelola ronde dinamis dan penawaran tersegel per tahap paket.
          </p>
        </div>
        <div class="eb-shell-header-actions">
          <Button
            v-if="can('bidding_ronde_konfigurasi') && !isVendorRole"
            label="Tambah ronde"
            icon="pi pi-plus"
            size="small"
            @click="openCreateRonde"
          />
          <Button
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Muat ulang"
            :loading="loading"
            @click="loadList"
          />
        </div>
      </div>

      <div class="eb-shell-body">
        <div class="eb-kpi">
          <div class="eb-kpi-item">
            <span>Draf</span>
            <strong>{{ counts.draft }}</strong>
          </div>
          <div class="eb-kpi-item">
            <span>Berjalan</span>
            <strong>{{ counts.ongoing }}</strong>
          </div>
          <div class="eb-kpi-item">
            <span>Ditutup</span>
            <strong>{{ counts.closed }}</strong>
          </div>
          <div class="eb-kpi-item">
            <span>Total</span>
            <strong>{{ counts.total }}</strong>
          </div>
        </div>

        <div class="eb-toolbar">
          <Select
            v-if="!isVendorRole && tahapOptions.length"
            v-model="filterTahapId"
            :options="tahapOptions"
            option-label="label"
            option-value="value"
            placeholder="Filter tahap e-Bidding"
            show-clear
            size="small"
            @change="onSearch"
          />
          <InputText
            v-model="keyword"
            placeholder="Cari label / paket…"
            size="small"
            @keyup.enter="onSearch"
          />
          <Button label="Cari" icon="pi pi-search" size="small" @click="onSearch" />
        </div>

        <DataTable
          :value="rondeRows"
          :loading="loading"
          data-key="bidding_ronde_id"
          size="small"
          striped-rows
          empty-message="Belum ada ronde."
        >
          <template #empty>
            <div class="eb-empty">
              <img :src="emptyTableImg" alt="" />
              <p>Belum ada data ronde bidding.</p>
            </div>
          </template>
          <Column field="bidding_ronde_urutan" header="#" style="width: 3rem" />
          <Column field="bidding_ronde_label" header="Label" />
          <Column header="Paket">
            <template #body="{ data }">{{ data.paket_judul || '—' }}</template>
          </Column>
          <Column header="Tipe">
            <template #body="{ data }">
              {{ data.bidding_tipe_ronde_nama || data.bidding_tipe_ronde_kode || '—' }}
            </template>
          </Column>
          <Column header="Status">
            <template #body="{ data }">
              <Tag
                :value="statusLabel(data.bidding_ronde_status)"
                :severity="statusSeverity[data.bidding_ronde_status] || 'secondary'"
              />
            </template>
          </Column>
          <Column header="Jadwal">
            <template #body="{ data }">
              {{ dt(data.bidding_ronde_mulai) }} – {{ dt(data.bidding_ronde_selesai) }}
            </template>
          </Column>
          <Column header="Aksi" style="width: 8rem">
            <template #body="{ data }">
              <div class="eb-actions-row">
                <Button
                  icon="pi pi-eye"
                  text
                  rounded
                  size="small"
                  aria-label="Detail"
                  @click="openDetail(data)"
                />
                <Button
                  v-if="isVendorRole && data.bidding_ronde_status === 'ongoing' && can('bidding_submission_submit')"
                  icon="pi pi-send"
                  text
                  rounded
                  size="small"
                  aria-label="Kirim penawaran"
                  @click="openSubmitForm(data)"
                />
              </div>
            </template>
          </Column>
        </DataTable>
      </div>

      <div class="eb-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="rows"
          :total-records="rondeTotal"
          :rows-per-page-options="rowsPerPageOptions"
          @page="onPage"
        />
      </div>
    </div>

    <!-- DETAIL -->
    <div v-else class="eb-shell">
      <div class="eb-shell-header">
        <div class="eb-shell-header-text">
          <h2 class="eb-title">{{ selectedRonde?.bidding_ronde_label || 'Detail ronde' }}</h2>
          <p class="eb-subtitle">
            {{ selectedRonde?.paket_judul || '—' }} · Urutan
            {{ selectedRonde?.bidding_ronde_urutan || '—' }}
          </p>
        </div>
        <div class="eb-shell-header-actions">
          <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="backToList" />
          <Button
            v-if="can('bidding_ronde_konfigurasi') && !isVendorRole"
            label="Tambah ronde"
            icon="pi pi-plus"
            size="small"
            @click="openCreateRonde"
          />
        </div>
      </div>

      <div class="eb-shell-body">
        <div class="eb-detail-meta">
          <span>
            Status:
            <Tag
              :value="statusLabel(selectedRonde?.bidding_ronde_status)"
              :severity="statusSeverity[selectedRonde?.bidding_ronde_status] || 'secondary'"
            />
          </span>
          <span>Tipe: {{ selectedRonde?.bidding_tipe_ronde_nama || '—' }}</span>
          <span>Jendela: {{ dt(selectedRonde?.bidding_ronde_mulai) }} – {{ dt(selectedRonde?.bidding_ronde_selesai) }}</span>
        </div>

        <Message v-if="isVendorRole" severity="info" class="mb-3" :closable="false">
          Kirim penawaran pada ronde yang sedang berjalan. Harga disegel sampai panitia membuka submission.
        </Message>

        <h3 class="eb-title" style="font-size: 0.95rem; margin-bottom: 0.5rem">Ronde pada tahap</h3>
        <DataTable
          :value="tahapRondeRows"
          :loading="detailLoading"
          data-key="bidding_ronde_id"
          size="small"
          striped-rows
          class="mb-3"
        >
          <Column field="bidding_ronde_urutan" header="#" style="width: 3rem" />
          <Column field="bidding_ronde_label" header="Label" />
          <Column header="Status">
            <template #body="{ data }">
              <Tag
                :value="statusLabel(data.bidding_ronde_status)"
                :severity="statusSeverity[data.bidding_ronde_status] || 'secondary'"
              />
            </template>
          </Column>
          <Column header="Flag">
            <template #body="{ data }">
              <span v-if="data.bidding_ronde_wajib_dokumen">Dok </span>
              <span v-if="data.bidding_ronde_wajib_harga">Harga </span>
              <span v-if="data.bidding_ronde_ceiling_otomatis">Ceiling </span>
              <span v-if="data.bidding_ronde_wajib_perbaikan_harga">Perbaikan</span>
              <span v-if="!data.bidding_ronde_wajib_dokumen && !data.bidding_ronde_wajib_harga">—</span>
            </template>
          </Column>
          <Column header="Aksi" style="min-width: 12rem">
            <template #body="{ data }">
              <div class="eb-actions-row">
                <Button
                  v-if="!isVendorRole && data.bidding_ronde_status === 'draft' && can('bidding_ronde_konfigurasi')"
                  icon="pi pi-pencil"
                  text
                  rounded
                  size="small"
                  aria-label="Ubah"
                  @click="openEditRonde(data)"
                />
                <Button
                  v-if="!isVendorRole && data.bidding_ronde_status === 'draft' && can('bidding_ronde_buka')"
                  icon="pi pi-play"
                  text
                  rounded
                  size="small"
                  aria-label="Buka"
                  @click="bukaRonde(data)"
                />
                <Button
                  v-if="!isVendorRole && data.bidding_ronde_status === 'ongoing' && can('bidding_ronde_tutup')"
                  icon="pi pi-stop"
                  text
                  rounded
                  size="small"
                  aria-label="Tutup"
                  @click="tutupRonde(data)"
                />
                <Button
                  v-if="!isVendorRole && can('bidding_ronde_peserta_filter') && data.bidding_ronde_status !== 'closed'"
                  icon="pi pi-users"
                  text
                  rounded
                  size="small"
                  aria-label="Peserta"
                  @click="openPesertaForm(data)"
                />
                <Button
                  v-if="isVendorRole && data.bidding_ronde_status === 'ongoing' && can('bidding_submission_submit')"
                  icon="pi pi-send"
                  text
                  rounded
                  size="small"
                  aria-label="Submit"
                  @click="openSubmitForm(data)"
                />
                <Button
                  icon="pi pi-eye"
                  text
                  rounded
                  size="small"
                  aria-label="Pilih"
                  @click="selectedRonde = data; loadSubmissions()"
                />
              </div>
            </template>
          </Column>
        </DataTable>

        <div class="eb-shell-header-actions mb-2" style="justify-content: space-between">
          <h3 class="eb-title" style="font-size: 0.95rem; margin: 0">Submission</h3>
          <Button
            v-if="!isVendorRole && selectedRonde?.bidding_ronde_status === 'closed' && can('bidding_submission_buka')"
            label="Unseal"
            icon="pi pi-lock-open"
            size="small"
            :loading="saving"
            @click="unsealSubmissions"
          />
        </div>
        <DataTable :value="submissionRows" size="small" striped-rows empty-message="Belum ada submission.">
          <Column field="vendor_nama" header="Penyedia">
            <template #body="{ data }">{{ data.vendor_nama || data.vendor_id || '—' }}</template>
          </Column>
          <Column header="Harga">
            <template #body="{ data }">
              {{ data.bidding_submission_disegel && !isVendorRole ? '••••' : money(data.bidding_submission_harga) }}
            </template>
          </Column>
          <Column header="TKDN">
            <template #body="{ data }">
              {{ data.bidding_submission_disegel && !isVendorRole ? '••••' : (data.bidding_submission_tkdn ?? '—') }}
            </template>
          </Column>
          <Column header="Disegel">
            <template #body="{ data }">
              <Tag :value="data.bidding_submission_disegel ? 'Ya' : 'Tidak'" :severity="data.bidding_submission_disegel ? 'warn' : 'success'" />
            </template>
          </Column>
          <Column header="Dikirim">
            <template #body="{ data }">{{ dt(data.bidding_submission_dikirim_pada) }}</template>
          </Column>
        </DataTable>
      </div>
    </div>

    <!-- Modal konfigurasi ronde -->
    <AppModalDialog
      v-model:visible="showRondeForm"
      variant="primary"
      icon="pi pi-cog"
      :title="rondeForm.bidding_ronde_id ? 'Ubah ronde' : 'Tambah ronde'"
      subtitle="Konfigurasi data-driven — bukan enum hardcoded"
      size="form"
      maximizable
    >
      <div class="eb-form-grid">
        <div class="eb-field eb-field-full">
          <label>Tahap e-Bidding</label>
          <Select
            v-model="rondeForm.paket_tahap_id"
            :options="tahapOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih tahap"
            :disabled="Boolean(rondeForm.bidding_ronde_id)"
          />
        </div>
        <div class="eb-field">
          <label>Urutan</label>
          <InputNumber v-model="rondeForm.bidding_ronde_urutan" :min="1" show-buttons />
        </div>
        <div class="eb-field">
          <label>Tipe ronde</label>
          <Select
            v-model="rondeForm.bidding_tipe_ronde_id"
            :options="tipeOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih tipe"
          />
        </div>
        <div class="eb-field eb-field-full">
          <label>Label</label>
          <InputText v-model="rondeForm.bidding_ronde_label" placeholder="Mis. RFI / RFP / RFQ / BAFO" />
        </div>
        <div class="eb-field">
          <label>Mulai</label>
          <DatePicker v-model="rondeForm.bidding_ronde_mulai" show-time hour-format="24" fluid />
        </div>
        <div class="eb-field">
          <label>Selesai</label>
          <DatePicker v-model="rondeForm.bidding_ronde_selesai" show-time hour-format="24" fluid />
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_wajib_dokumen" :binary="true" />
            Wajib dokumen
          </label>
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_wajib_harga" :binary="true" />
            Wajib harga
          </label>
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_ceiling_otomatis" :binary="true" />
            Ceiling otomatis
          </label>
        </div>
        <div class="eb-field">
          <label class="flex align-items-center gap-2">
            <Checkbox v-model="rondeForm.bidding_ronde_wajib_perbaikan_harga" :binary="true" />
            Wajib perbaikan harga
          </label>
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showRondeForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveRonde" />
      </template>
    </AppModalDialog>

    <!-- Modal peserta -->
    <AppModalDialog
      v-model:visible="showPesertaForm"
      variant="info"
      icon="pi pi-users"
      title="Filter peserta"
      subtitle="Include / exclude / withdrawn per vendor"
      size="md"
    >
      <div class="eb-form-grid">
        <div class="eb-field eb-field-full">
          <label>Vendor ID (UUID)</label>
          <InputText v-model="pesertaForm.vendor_id" placeholder="UUID vendor" />
        </div>
        <div class="eb-field eb-field-full">
          <label>Status</label>
          <Select
            v-model="pesertaForm.status"
            :options="pesertaStatusOptions"
            option-label="label"
            option-value="value"
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showPesertaForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="savePeserta" />
      </template>
    </AppModalDialog>

    <!-- Modal submit vendor -->
    <AppModalDialog
      v-model:visible="showSubmitForm"
      variant="primary"
      icon="pi pi-send"
      title="Kirim penawaran"
      subtitle="Harga disegel sampai ronde ditutup dan di-unseal"
      size="form"
    >
      <div class="eb-form-grid">
        <div class="eb-field">
          <label>Harga</label>
          <InputNumber v-model="submitForm.harga" mode="currency" currency="IDR" locale="id-ID" :min="0" />
        </div>
        <div class="eb-field">
          <label>TKDN (%)</label>
          <InputNumber v-model="submitForm.tkdn" :min="0" :max="100" suffix=" %" />
        </div>
        <div class="eb-field">
          <label>Jenis dokumen</label>
          <InputText v-model="submitForm.dokumen_jenis" placeholder="Mis. teknis" />
        </div>
        <div class="eb-field">
          <label>URL dokumen</label>
          <Textarea v-model="submitForm.dokumen_url" rows="2" auto-resize />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSubmitForm = false" />
        <Button label="Kirim" icon="pi pi-send" :loading="saving" @click="saveSubmit" />
      </template>
    </AppModalDialog>
  </div>
</template>
