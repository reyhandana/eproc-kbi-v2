<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import Column from 'primevue/column';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './tender.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'tender';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Mode tampilan: list | detail. */
const viewMode = ref('list');
/** Tab list: portal | partisipasi. */
const listTab = ref('portal');
/** Baris portal paket. */
const portalRows = ref([]);
/** Total portal. */
const portalTotal = ref(0);
/** Baris partisipasi. */
const partisipasiRows = ref([]);
/** Total partisipasi. */
const partisipasiTotal = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Ringkasan data_list. */
const summary = ref(null);
/** Paket terpilih (portal). */
const selectedPaket = ref(null);
/** Tab detail aktif. */
const detailTab = ref('info');
/** Loading aksi detail. */
const detailLoading = ref(false);
/** Data aanwijzing. */
const aanwijzingData = ref(null);
/** Daftar beauty contest. */
const bcRows = ref([]);
/** Opsi paket picklist. */
const paketOptions = ref([]);
/** Opsi vendor picklist. */
const vendorOptions = ref([]);
/** Dialog undangan. */
const showUndangan = ref(false);
/** Dialog aanwijzing upsert. */
const showAanwijzingForm = ref(false);
/** Dialog tanya. */
const showTanyaForm = ref(false);
/** Dialog jawab. */
const showJawabForm = ref(false);
/** Dialog BC. */
const showBcForm = ref(false);
/** Dialog skor BC. */
const showSkorForm = ref(false);
/** Saving flag. */
const saving = ref(false);
/** ID tanya-jawab yang dijawab. */
const jawabTargetId = ref(null);
/** ID BC untuk skor. */
const skorTargetId = ref(null);
/** paket_tahap_id input untuk aanwijzing/BC. */
const tahapIdInput = ref('');

/** Form undangan. */
const undanganForm = reactive({
  paket_id: null,
  vendor_ids: [],
});

/** Form aanwijzing. */
const aanwijzingForm = reactive({
  paket_tahap_id: '',
  aanwijzing_jadwal: null,
  aanwijzing_lokasi: '',
  aanwijzing_notulen_url: '',
});

/** Form pertanyaan. */
const tanyaForm = reactive({
  pertanyaan: '',
});

/** Form jawaban. */
const jawabForm = reactive({
  jawaban: '',
});

/** Form BC. */
const bcForm = reactive({
  paket_tahap_id: '',
  vendor_id: null,
  beauty_contest_jadwal: null,
  beauty_contest_catatan: '',
});

/** Form skor. */
const skorForm = reactive({
  skor: null,
});

/** Role vendor own-data dari summary. */
const isVendorRole = computed(() => summary.value?.role === 'vendor');

/** Severity Tag status paket. */
const statusSeverity = {
  published: 'info',
  berjalan: 'warn',
  draft: 'secondary',
};

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status paket. */
function statusLabel(status) {
  const map = {
    published: 'Terbit',
    berjalan: 'Berjalan',
    draft: 'Draf',
  };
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

/** Muat picklist panitia. */
async function loadPicklists() {
  try {
    if (can('tender_paket_picklist')) {
      const res = await module(MODULE_ID, 'tender', 'paket_picklist', {});
      paketOptions.value = unwrapList(res.result).map((p) => ({
        label: `${p.paket_judul} (${statusLabel(p.paket_status)})`,
        value: p.paket_id,
        request_id: p.request_id,
      }));
    }
  } catch {
    paketOptions.value = [];
  }
}

/** Muat vendor picklist (opsional filter paket). */
async function loadVendorPicklist(paketId) {
  try {
    if (!can('tender_vendor_picklist')) {
      vendorOptions.value = [];
      return;
    }
    const res = await module(MODULE_ID, 'tender', 'vendor_picklist', {
      paket_id: paketId || undanganForm.paket_id || undefined,
    });
    vendorOptions.value = unwrapList(res.result).map((v) => ({
      label: `${v.vendor_nama}${v.vendor_npwp ? ` · ${v.vendor_npwp}` : ''}`,
      value: v.vendor_id,
    }));
  } catch {
    vendorOptions.value = [];
  }
}

/** Muat ringkasan + list awal. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    const meta = await module(MODULE_ID, 'data', 'list', { page: 1, limit: limit.value });
    summary.value = meta?.summary ?? meta?.result?.summary ?? {
      role: meta?.result?.role,
      own_vendor_id: meta?.result?.own_vendor_id,
      total_partisipasi: meta?.total ?? 0,
    };
    // data_list: result = rows partisipasi, summary di root
    if (Array.isArray(meta?.result)) {
      partisipasiRows.value = meta.result;
      partisipasiTotal.value = Number(meta.total ?? 0);
    } else {
      partisipasiRows.value = unwrapList(meta?.result);
      partisipasiTotal.value = Number(meta?.total ?? summary.value?.total_partisipasi ?? 0);
    }
    await loadPicklists();
    await loadPortal();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat portal paket publik. */
async function loadPortal() {
  if (!can('paket_publik_list') && !can('data_list')) {
    portalRows.value = [];
    portalTotal.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'paket_publik', 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value || undefined,
    });
    portalRows.value = unwrapList(res.result);
    portalTotal.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat ulang partisipasi. */
async function loadPartisipasi() {
  if (!can('data_list')) return;
  loading.value = true;
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'data', 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value || undefined,
    });
    summary.value = res?.summary ?? summary.value;
    partisipasiRows.value = unwrapList(res.result);
    partisipasiTotal.value = Number(res.total ?? 0);
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Cari ulang tab aktif. */
async function onSearch() {
  first.value = 0;
  if (listTab.value === 'portal') {
    await loadPortal();
  } else {
    await loadPartisipasi();
  }
}

/** Ganti tab list portal/partisipasi. */
async function onListTab(val) {
  listTab.value = val;
  first.value = 0;
  await onSearch();
}

/** Ganti halaman paginator. */
async function onPage(e) {
  onPaginatorPage(e);
  if (viewMode.value !== 'list') return;
  if (listTab.value === 'portal') {
    await loadPortal();
  } else {
    await loadPartisipasi();
  }
}

/** Buka detail paket dari portal. */
async function openPaket(row) {
  selectedPaket.value = row;
  viewMode.value = 'detail';
  detailTab.value = 'info';
  aanwijzingData.value = null;
  bcRows.value = [];
  tahapIdInput.value = '';
}

/** Kembali ke list. */
function backToList() {
  viewMode.value = 'list';
  selectedPaket.value = null;
  aanwijzingData.value = null;
}

/** Apply ke paket terbuka. */
async function onApply() {
  if (!selectedPaket.value?.paket_id || !can('apply_paket')) return;
  const ok = await confirm({
    title: 'Daftar apply',
    text: `Ajukan partisipasi ke paket "${selectedPaket.value.paket_judul}"?`,
  });
  if (!ok) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'apply', 'paket', {
      paket_id: selectedPaket.value.paket_id,
    });
    toast.success(res?.message || 'Apply berhasil.');
    await loadPartisipasi();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka dialog undangan. */
async function openUndangan() {
  undanganForm.paket_id = selectedPaket.value?.paket_id ?? null;
  undanganForm.vendor_ids = [];
  await loadVendorPicklist(undanganForm.paket_id);
  showUndangan.value = true;
}

/** Kirim undangan. */
async function submitUndangan() {
  if (!undanganForm.paket_id) {
    toast.warning('Pilih paket.');
    return;
  }
  if (!Array.isArray(undanganForm.vendor_ids) || undanganForm.vendor_ids.length === 0) {
    toast.warning('Pilih minimal satu penyedia.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'undangan', 'kirim', {
      paket_id: undanganForm.paket_id,
      vendor_ids: undanganForm.vendor_ids,
    });
    toast.success(res?.message || 'Undangan terkirim.');
    showUndangan.value = false;
    await loadPartisipasi();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat aanwijzing by tahap id. */
async function loadAanwijzing() {
  const tahapId = String(tahapIdInput.value || '').trim();
  const aanwijzingId = aanwijzingData.value?.aanwijzing?.aanwijzing_id;
  if (!tahapId && !aanwijzingId) {
    toast.warning('Isi ID tahap paket (paket_tahap_id).');
    return;
  }
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'get', {
      paket_tahap_id: tahapId || undefined,
      aanwijzing_id: aanwijzingId || undefined,
    });
    aanwijzingData.value = res?.result ?? res;
    if (aanwijzingData.value?.aanwijzing?.paket_tahap_id) {
      tahapIdInput.value = String(aanwijzingData.value.aanwijzing.paket_tahap_id);
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    detailLoading.value = false;
  }
}

/** Buka form upsert aanwijzing. */
function openAanwijzingForm() {
  const a = aanwijzingData.value?.aanwijzing;
  aanwijzingForm.paket_tahap_id = String(
    tahapIdInput.value || a?.paket_tahap_id || '',
  );
  aanwijzingForm.aanwijzing_jadwal = a?.aanwijzing_jadwal
    ? new Date(a.aanwijzing_jadwal)
    : null;
  aanwijzingForm.aanwijzing_lokasi = a?.aanwijzing_lokasi || '';
  aanwijzingForm.aanwijzing_notulen_url = a?.aanwijzing_notulen_url || '';
  showAanwijzingForm.value = true;
}

/** Simpan aanwijzing. */
async function submitAanwijzing() {
  if (!aanwijzingForm.paket_tahap_id) {
    toast.warning('paket_tahap_id wajib.');
    return;
  }
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'upsert', {
      paket_tahap_id: aanwijzingForm.paket_tahap_id,
      aanwijzing_jadwal: aanwijzingForm.aanwijzing_jadwal
        ? aanwijzingForm.aanwijzing_jadwal.toISOString()
        : null,
      aanwijzing_lokasi: aanwijzingForm.aanwijzing_lokasi || null,
      aanwijzing_notulen_url: aanwijzingForm.aanwijzing_notulen_url || null,
    });
    toast.success(res?.message || 'Aanwijzing disimpan.');
    showAanwijzingForm.value = false;
    tahapIdInput.value = aanwijzingForm.paket_tahap_id;
    await loadAanwijzing();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Set presensi hadir. */
async function setPresensi(hadir) {
  const mid = aanwijzingData.value?.aanwijzing?.aanwijzing_id;
  if (!mid || !can('aanwijzing_presensi_set')) return;
  saving.value = true;
  try {
    const payload = {
      aanwijzing_id: mid,
      aanwijzing_presensi_hadir: hadir,
    };
    if (!isVendorRole.value) {
      toast.warning('Pilih vendor_id lewat API/panitia (MVP: vendor own).');
    }
    const res = await module(MODULE_ID, 'aanwijzing_presensi', 'set', payload);
    toast.success(res?.message || 'Presensi disimpan.');
    await loadAanwijzing();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Kirim pertanyaan. */
async function submitTanya() {
  const mid = aanwijzingData.value?.aanwijzing?.aanwijzing_id;
  if (!mid) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'aanwijzing_tanya', 'insert', {
      aanwijzing_id: mid,
      aanwijzing_pertanyaan: tanyaForm.pertanyaan,
    });
    toast.success(res?.message || 'Pertanyaan terkirim.');
    showTanyaForm.value = false;
    tanyaForm.pertanyaan = '';
    await loadAanwijzing();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form jawab. */
function openJawab(row) {
  jawabTargetId.value = row.aanwijzing_tanya_jawab_id;
  jawabForm.jawaban = row.aanwijzing_jawaban || '';
  showJawabForm.value = true;
}

/** Simpan jawaban. */
async function submitJawab() {
  if (!jawabTargetId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'aanwijzing', 'jawab', {
      aanwijzing_tanya_jawab_id: jawabTargetId.value,
      aanwijzing_jawaban: jawabForm.jawaban,
    });
    toast.success(res?.message || 'Jawaban disimpan.');
    showJawabForm.value = false;
    await loadAanwijzing();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Muat beauty contest. */
async function loadBc() {
  if (!can('beauty_contest_list')) {
    bcRows.value = [];
    return;
  }
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'list', {
      paket_id: selectedPaket.value?.paket_id,
      paket_tahap_id: tahapIdInput.value || undefined,
    });
    bcRows.value = unwrapList(res.result);
  } catch (e) {
    toast.error(formatUserFacingError(e));
    bcRows.value = [];
  } finally {
    detailLoading.value = false;
  }
}

/** Buka form BC. */
async function openBcForm() {
  bcForm.paket_tahap_id = tahapIdInput.value || '';
  bcForm.vendor_id = null;
  bcForm.beauty_contest_jadwal = null;
  bcForm.beauty_contest_catatan = '';
  await loadVendorPicklist(selectedPaket.value?.paket_id);
  showBcForm.value = true;
}

/** Simpan BC. */
async function submitBc() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'upsert', {
      paket_tahap_id: bcForm.paket_tahap_id,
      vendor_id: bcForm.vendor_id,
      beauty_contest_jadwal: bcForm.beauty_contest_jadwal
        ? bcForm.beauty_contest_jadwal.toISOString()
        : null,
      beauty_contest_catatan: bcForm.beauty_contest_catatan || null,
    });
    toast.success(res?.message || 'Beauty contest disimpan.');
    showBcForm.value = false;
    await loadBc();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka form skor. */
function openSkor(row) {
  skorTargetId.value = row.beauty_contest_id;
  skorForm.skor = row.beauty_contest_skor != null ? Number(row.beauty_contest_skor) : null;
  showSkorForm.value = true;
}

/** Simpan skor. */
async function submitSkor() {
  if (!skorTargetId.value) return;
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'beauty_contest', 'skor', {
      beauty_contest_id: skorTargetId.value,
      beauty_contest_skor: skorForm.skor,
    });
    toast.success(res?.message || 'Skor disimpan.');
    showSkorForm.value = false;
    await loadBc();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Ganti tab detail. */
async function onDetailTab(val) {
  detailTab.value = val;
  if (val === 'aanwijzing' && tahapIdInput.value) {
    await loadAanwijzing();
  }
  if (val === 'bc') {
    await loadBc();
  }
}

onMounted(() => {
  boot();
});
</script>

<template>
  <div class="module-tender">
    <AppPageAlert v-if="pageError" :message="pageError" class="mb-2" />

    <!-- LIST -->
    <EprocDomainCard
      v-if="viewMode === 'list'"
      title="Tender &amp; Aanwijzing"
      description="Portal paket terbit, undangan/apply, aanwijzing, dan beauty contest"
      icon="ti ti-mail"
    >
      <template #actions>
        <Button
          v-if="can('undangan_kirim')"
          label="Kirim undangan"
          icon="pi pi-send"
          @click="openUndangan"
        />
        <Button
          label="Muat ulang"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          :loading="loading"
          @click="boot"
        />
      </template>

      <div v-if="summary" class="et-kpi mb-3">
        <div class="et-kpi-item">
          <span class="et-kpi-label">Peran</span>
          <span class="et-kpi-value">{{ summary.role || '—' }}</span>
        </div>
        <div class="et-kpi-item">
          <span class="et-kpi-label">Partisipasi</span>
          <span class="et-kpi-value">{{ summary.total_partisipasi ?? partisipasiTotal }}</span>
        </div>
      </div>

      <Tabs :value="listTab" @update:value="onListTab">
        <TabList>
          <Tab value="portal">
            <span class="inline-flex align-items-center gap-2">
              <i class="pi pi-globe" aria-hidden="true" /> Portal paket
            </span>
          </Tab>
          <Tab value="partisipasi">
            <span class="inline-flex align-items-center gap-2">
              <i class="pi pi-users" aria-hidden="true" /> Partisipasi
            </span>
          </Tab>
        </TabList>
        <TabPanels>
          <TabPanel value="portal">
            <AppTable
              :items="portalRows"
              :loading="loading"
              data-key="paket_id"
              :fill-viewport="false"
            >
              <template #toolbar>
                <AppTableToolbar>
                  <AppTableSearchBar :loading="loading" :show-filter="false" @search="onSearch">
                    <template #search>
                      <InputText
                        v-model="keyword"
                        placeholder="Cari judul / metode…"
                        @keyup.enter="onSearch"
                      />
                    </template>
                  </AppTableSearchBar>
                </AppTableToolbar>
              </template>
              <template #empty>
                <div class="et-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada paket terbit.</p>
                    </div>
              </template>
              <Column field="paket_judul" header="Judul" />
              <Column header="Metode">
                <template #body="{ data }">
                  {{ data.metode_nama || data.metode_kode || '—' }}
                  <Tag
                    v-if="data.metode_terbuka"
                    class="ml-1"
                    severity="success"
                    value="Terbuka"
                  />
                  <Tag v-else class="ml-1" severity="secondary" value="Terbatas" />
                </template>
              </Column>
              <Column header="Status">
                <template #body="{ data }">
                  <Tag
                    :severity="statusSeverity[data.paket_status] || 'secondary'"
                    :value="statusLabel(data.paket_status)"
                  />
                </template>
              </Column>
              <Column header="Aksi" style="width: 8rem">
                <template #body="{ data }">
                  <Button
                    icon="pi pi-eye"
                    text
                    rounded
                    aria-label="Buka detail"
                    @click="openPaket(data)"
                  />
                </template>
              </Column>
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="portalTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>
          <TabPanel value="partisipasi">
            <AppTable
              :items="partisipasiRows"
              :loading="loading"
              data-key="tender_undangan_id"
              :fill-viewport="false"
            >
              <template #toolbar>
                <AppTableToolbar>
                  <AppTableSearchBar :loading="loading" :show-filter="false" @search="onSearch">
                    <template #search>
                      <InputText
                        v-model="keyword"
                        placeholder="Cari partisipasi…"
                        @keyup.enter="onSearch"
                      />
                    </template>
                  </AppTableSearchBar>
                </AppTableToolbar>
              </template>
              <template #empty>
                <div class="et-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada partisipasi.</p>
                    </div>
              </template>
              <Column field="paket_judul" header="Paket" />
              <Column v-if="!isVendorRole" field="vendor_nama" header="Penyedia" />
              <Column header="Sumber">
                <template #body="{ data }">
                  <Tag
                    :severity="data.tender_undangan_sumber === 'apply' ? 'success' : 'info'"
                    :value="data.tender_undangan_sumber"
                  />
                </template>
              </Column>
              <Column header="Status paket">
                <template #body="{ data }">
                  {{ statusLabel(data.paket_status) }}
                </template>
              </Column>
              <Column header="Aksi" style="width: 8rem">
                <template #body="{ data }">
                  <Button
                    icon="pi pi-eye"
                    text
                    rounded
                    aria-label="Buka paket"
                    @click="openPaket({
                      paket_id: data.paket_id,
                      paket_judul: data.paket_judul,
                      paket_status: data.paket_status,
                      metode_kode: data.metode_kode,
                      metode_nama: data.metode_nama,
                      metode_terbuka: false,
                    })"
                  />
                </template>
              </Column>
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="partisipasiTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </EprocDomainCard>

    <!-- DETAIL -->
    <EprocDomainCard
      v-else
      :title="selectedPaket?.paket_judul || 'Detail paket'"
      :description="`${statusLabel(selectedPaket?.paket_status)} · ${selectedPaket?.metode_nama || selectedPaket?.metode_kode || '—'}`"
      icon="ti ti-mail"
    >
      <template #actions>
        <Button
          v-if="can('apply_paket') && selectedPaket?.metode_terbuka"
          label="Apply"
          icon="pi pi-check"
          :loading="saving"
          @click="onApply"
        />
        <Button
          v-if="can('undangan_kirim')"
          label="Undang"
          icon="pi pi-send"
          severity="secondary"
          @click="openUndangan"
        />
        <Button label="Kembali" icon="pi pi-arrow-left" text @click="backToList" />
      </template>

      <Tabs :value="detailTab" @update:value="onDetailTab">
          <TabList>
            <Tab value="info">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-info-circle" aria-hidden="true" /> Info
              </span>
            </Tab>
            <Tab value="aanwijzing">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-calendar" aria-hidden="true" /> Aanwijzing
              </span>
            </Tab>
            <Tab value="bc">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-star" aria-hidden="true" /> Beauty contest
              </span>
            </Tab>
          </TabList>
          <TabPanels>
            <TabPanel value="info">
              <div class="et-panel">
                <div class="et-meta-grid">
                  <div>
                    <span class="et-meta-label">Judul</span>
                    <span class="et-meta-value">{{ selectedPaket?.paket_judul }}</span>
                  </div>
                  <div>
                    <span class="et-meta-label">Status</span>
                    <span class="et-meta-value">{{ statusLabel(selectedPaket?.paket_status) }}</span>
                  </div>
                  <div>
                    <span class="et-meta-label">Metode</span>
                    <span class="et-meta-value">
                      {{ selectedPaket?.metode_nama || '—' }}
                      <template v-if="selectedPaket?.metode_terbuka"> (terbuka)</template>
                      <template v-else> (terbatas / undangan)</template>
                    </span>
                  </div>
                </div>
                <Message v-if="isVendorRole && !selectedPaket?.metode_terbuka" severity="info" :closable="false">
                  Metode terbatas: partisipasi hanya setelah undangan panitia.
                </Message>
              </div>
            </TabPanel>

            <TabPanel value="aanwijzing">
              <div class="et-toolbar mb-2">
                <InputText
                  v-model="tahapIdInput"
                  placeholder="paket_tahap_id (UUID tahap aanwijzing)"
                  class="w-full"
                  style="min-width: 18rem"
                />
                <Button label="Muat" icon="pi pi-search" :loading="detailLoading" @click="loadAanwijzing" />
                <Button
                  v-if="can('aanwijzing_upsert')"
                  label="Atur jadwal"
                  icon="pi pi-pencil"
                  @click="openAanwijzingForm"
                />
              </div>

              <div v-if="aanwijzingData?.aanwijzing" class="et-panel mb-2">
                <div class="et-meta-grid">
                  <div>
                    <span class="et-meta-label">Jadwal</span>
                    <span class="et-meta-value">{{ dt(aanwijzingData.aanwijzing.aanwijzing_jadwal) }}</span>
                  </div>
                  <div>
                    <span class="et-meta-label">Lokasi</span>
                    <span class="et-meta-value">{{ aanwijzingData.aanwijzing.aanwijzing_lokasi || '—' }}</span>
                  </div>
                  <div>
                    <span class="et-meta-label">Notulen / BA</span>
                    <span class="et-meta-value">
                      <a
                        v-if="aanwijzingData.aanwijzing.aanwijzing_notulen_url"
                        :href="aanwijzingData.aanwijzing.aanwijzing_notulen_url"
                        target="_blank"
                        rel="noopener"
                      >Tautan</a>
                      <template v-else>—</template>
                    </span>
                  </div>
                </div>
                <div class="et-toolbar">
                  <Button
                    v-if="can('aanwijzing_presensi_set')"
                    label="Hadir"
                    icon="pi pi-check"
                    size="small"
                    @click="setPresensi(true)"
                  />
                  <Button
                    v-if="can('aanwijzing_presensi_set')"
                    label="Tidak hadir"
                    icon="pi pi-times"
                    size="small"
                    severity="secondary"
                    outlined
                    @click="setPresensi(false)"
                  />
                  <Button
                    v-if="can('aanwijzing_tanya_insert')"
                    label="Ajukan pertanyaan"
                    icon="pi pi-comment"
                    size="small"
                    @click="showTanyaForm = true"
                  />
                </div>
              </div>
              <Message v-else severity="secondary" :closable="false">
                Belum ada meeting — masukkan paket_tahap_id lalu muat atau buat jadwal.
              </Message>

              <h3 class="et-section-title">Presensi</h3>
              <AppTable
                :items="aanwijzingData?.presensi || []"
                :fill-viewport="false"
                class="mb-3"
              >
                <template #empty><span class="et-muted">Belum ada presensi.</span></template>
                <Column field="vendor_nama" header="Penyedia" />
                <Column header="Hadir">
                  <template #body="{ data }">
                    <Checkbox :model-value="!!data.aanwijzing_presensi_hadir" :binary="true" disabled />
                  </template>
                </Column>
              </AppTable>

              <h3 class="et-section-title">Q&amp;A</h3>
              <AppTable :items="aanwijzingData?.tanya_jawab || []" :fill-viewport="false">
                <template #empty><span class="et-muted">Belum ada pertanyaan.</span></template>
                <Column field="vendor_nama" header="Penyedia" />
                <Column field="aanwijzing_pertanyaan" header="Pertanyaan" />
                <Column field="aanwijzing_jawaban" header="Jawaban" />
                <Column v-if="can('aanwijzing_jawab')" header="Aksi" style="width: 6rem">
                  <template #body="{ data }">
                    <Button
                      icon="pi pi-reply"
                      text
                      rounded
                      aria-label="Jawab"
                      @click="openJawab(data)"
                    />
                  </template>
                </Column>
              </AppTable>
            </TabPanel>

            <TabPanel value="bc">
              <div class="et-toolbar mb-2">
                <InputText
                  v-model="tahapIdInput"
                  placeholder="paket_tahap_id (opsional filter)"
                  style="min-width: 16rem"
                />
                <Button label="Muat" icon="pi pi-refresh" :loading="detailLoading" @click="loadBc" />
                <Button
                  v-if="can('beauty_contest_upsert')"
                  label="Tambah / ubah"
                  icon="pi pi-plus"
                  @click="openBcForm"
                />
              </div>
              <Message severity="secondary" :closable="false" class="mb-2">
                Panel pluggable — kosong jika tahap beauty contest tidak ada di metode paket.
              </Message>
              <AppTable :items="bcRows" data-key="beauty_contest_id" :fill-viewport="false">
                <template #empty>
                  <div class="et-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Tidak ada data beauty contest.</p>
                    </div>
                </template>
                <Column field="vendor_nama" header="Penyedia" />
                <Column header="Jadwal">
                  <template #body="{ data }">{{ dt(data.beauty_contest_jadwal) }}</template>
                </Column>
                <Column field="beauty_contest_skor" header="Skor" />
                <Column field="beauty_contest_catatan" header="Catatan" />
                <Column v-if="can('beauty_contest_skor')" header="Aksi" style="width: 6rem">
                  <template #body="{ data }">
                    <Button
                      icon="pi pi-pencil"
                      text
                      rounded
                      aria-label="Isi skor"
                      @click="openSkor(data)"
                    />
                  </template>
                </Column>
              </AppTable>
            </TabPanel>
          </TabPanels>
        </Tabs>
    </EprocDomainCard>

    <!-- Dialog undangan -->
    <AppModalDialog
      v-model:visible="showUndangan"
      variant="primary"
      icon="pi pi-send"
      title="Kirim undangan"
      subtitle="Prefer request_vendor bila paket punya request; boleh tambah dari picklist"
      size="form"
      maximizable
    >
      <div class="et-form-grid">
        <div class="et-form-field">
          <label for="und-paket">Paket</label>
          <Select
            id="und-paket"
            v-model="undanganForm.paket_id"
            :options="paketOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih paket"
            class="w-full"
            @change="loadVendorPicklist(undanganForm.paket_id)"
          />
        </div>
        <div class="et-form-field">
          <label for="und-vendor">Penyedia (opsional — kosong = hanya dari request)</label>
          <MultiSelect
            id="und-vendor"
            v-model="undanganForm.vendor_ids"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            placeholder="Pilih penyedia"
            display="chip"
            class="w-full"
            filter
          />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showUndangan = false" />
        <Button label="Kirim" icon="pi pi-send" :loading="saving" @click="submitUndangan" />
      </template>
    </AppModalDialog>

    <!-- Dialog aanwijzing -->
    <AppModalDialog
      v-model:visible="showAanwijzingForm"
      variant="primary"
      icon="pi pi-calendar"
      title="Jadwal aanwijzing"
      size="form"
    >
      <div class="et-form-grid">
        <div class="et-form-field">
          <label for="aw-tahap">paket_tahap_id</label>
          <InputText id="aw-tahap" v-model="aanwijzingForm.paket_tahap_id" class="w-full" />
        </div>
        <div class="et-form-field">
          <label for="aw-jadwal">Jadwal</label>
          <DatePicker
            id="aw-jadwal"
            v-model="aanwijzingForm.aanwijzing_jadwal"
            show-time
            hour-format="24"
            class="w-full"
          />
        </div>
        <div class="et-form-field">
          <label for="aw-lokasi">Lokasi</label>
          <InputText id="aw-lokasi" v-model="aanwijzingForm.aanwijzing_lokasi" class="w-full" />
        </div>
        <div class="et-form-field">
          <label for="aw-notulen">URL notulen / BA</label>
          <InputText id="aw-notulen" v-model="aanwijzingForm.aanwijzing_notulen_url" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showAanwijzingForm = false" />
        <Button label="Simpan" :loading="saving" @click="submitAanwijzing" />
      </template>
    </AppModalDialog>

    <!-- Dialog tanya -->
    <AppModalDialog
      v-model:visible="showTanyaForm"
      variant="info"
      icon="pi pi-comment"
      title="Ajukan pertanyaan"
      size="md"
    >
      <div class="et-form-field">
        <label for="tanya">Pertanyaan</label>
        <Textarea id="tanya" v-model="tanyaForm.pertanyaan" rows="4" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showTanyaForm = false" />
        <Button label="Kirim" :loading="saving" @click="submitTanya" />
      </template>
    </AppModalDialog>

    <!-- Dialog jawab -->
    <AppModalDialog
      v-model:visible="showJawabForm"
      variant="primary"
      icon="pi pi-reply"
      title="Jawab pertanyaan"
      size="md"
    >
      <div class="et-form-field">
        <label for="jawab">Jawaban</label>
        <Textarea id="jawab" v-model="jawabForm.jawaban" rows="4" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showJawabForm = false" />
        <Button label="Simpan" :loading="saving" @click="submitJawab" />
      </template>
    </AppModalDialog>

    <!-- Dialog BC -->
    <AppModalDialog
      v-model:visible="showBcForm"
      variant="primary"
      icon="pi pi-star"
      title="Beauty contest"
      size="form"
    >
      <div class="et-form-grid">
        <div class="et-form-field">
          <label for="bc-tahap">paket_tahap_id</label>
          <InputText id="bc-tahap" v-model="bcForm.paket_tahap_id" class="w-full" />
        </div>
        <div class="et-form-field">
          <label for="bc-vendor">Penyedia</label>
          <Select
            id="bc-vendor"
            v-model="bcForm.vendor_id"
            :options="vendorOptions"
            option-label="label"
            option-value="value"
            class="w-full"
            filter
          />
        </div>
        <div class="et-form-field">
          <label for="bc-jadwal">Jadwal</label>
          <DatePicker
            id="bc-jadwal"
            v-model="bcForm.beauty_contest_jadwal"
            show-time
            hour-format="24"
            class="w-full"
          />
        </div>
        <div class="et-form-field">
          <label for="bc-catatan">Catatan</label>
          <Textarea id="bc-catatan" v-model="bcForm.beauty_contest_catatan" rows="3" class="w-full" />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBcForm = false" />
        <Button label="Simpan" :loading="saving" @click="submitBc" />
      </template>
    </AppModalDialog>

    <!-- Dialog skor -->
    <AppModalDialog
      v-model:visible="showSkorForm"
      variant="success"
      icon="pi pi-hashtag"
      title="Skor beauty contest"
      size="sm"
    >
      <div class="et-form-field">
        <label for="skor">Skor (≥ 0)</label>
        <InputNumber id="skor" v-model="skorForm.skor" :min="0" class="w-full" />
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSkorForm = false" />
        <Button label="Simpan" :loading="saving" @click="submitSkor" />
      </template>
    </AppModalDialog>
  </div>
</template>
