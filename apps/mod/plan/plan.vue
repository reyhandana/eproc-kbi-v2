<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableSearchBar from '@/components/ui/AppTableSearchBar.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import emptyTableImg from '@/assets/fw-empty-table.png';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './plan.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'plan';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError, formatCurrency } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Error di dalam dialog form. */
const formError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Dialog form paket. */
const showForm = ref(false);
/** Remount dialog agar state maximize tidak menempel. */
const formDialogKey = ref(0);
/** Baris paket halaman ini. */
const rowsData = ref([]);
/** Total record server. */
const total = ref(0);
/** Filter tahun anggaran. */
const filterTahun = ref(new Date().getFullYear());
/** Keyword nama paket. */
const keyword = ref('');
/** Ringkasan data_list (plan_type, binding). */
const summary = ref(null);
/** Loading form / aksi. */
const formLoading = ref(false);
/** Saving flag. */
const saving = ref(false);
/** Mode form: create | edit. */
const formMode = ref('create');
/** Opsi jenis pengadaan. */
const jenisOptions = ref([]);
/** Opsi metode pengadaan. */
const metodeOptions = ref([]);
/** Opsi jenis kontrak dari master (value = kode). */
const jenisKontrakOptions = ref([]);

/** Form paket lima bagian. */
const form = reactive({
  plan_item_id: null,
  plan_tahun: new Date().getFullYear(),
  plan_item_unit: '',
  plan_item_nama: '',
  jenis_pengadaan_id: null,
  plan_item_lokasi: '',
  plan_item_uraian: '',
  plan_item_latar_belakang: '',
  plan_item_tujuan: '',
  plan_item_ruang_lingkup: '',
  plan_item_volume: null,
  plan_item_satuan: '',
  plan_item_sumber_anggaran: '',
  plan_item_kode_anggaran: '',
  plan_item_pagu: null,
  metode_id: null,
  plan_item_jenis_kontrak: null,
  plan_item_tgl_mulai_pengadaan: null,
  plan_item_tgl_target_kontrak: null,
  plan_item_tgl_mulai_pelaksanaan: null,
  plan_item_tgl_selesai: null,
  plan_item_pic: '',
  plan_item_unit_kerja: '',
  plan_item_catatan: '',
  plan_item_status: 'draft',
  plan_item_saldo: null,
});

/** Severity Tag per status paket. */
const statusSeverity = {
  draft: 'secondary',
  dikirim: 'info',
  final: 'success',
};

/** Fitur plan aktif menurut flag tenant. */
const planEnabled = computed(() => summary.value?.plan_enabled !== false && summary.value?.plan_type !== 'none');
/** Label tipe plan aktif. */
const planTypeLabel = computed(() => String(summary.value?.plan_type ?? 'none').toUpperCase());
/** Paket final tidak dapat diubah. */
const isFinal = computed(() => form.plan_item_status === 'final');
/** Boleh simpan. */
const canSave = computed(() => planEnabled.value && !isFinal.value && (can('plan_insert') || can('plan_update')));
/** Boleh kirim dari draf. */
const canKirim = computed(
  () => planEnabled.value && form.plan_item_status === 'draft' && formMode.value === 'edit' && can('plan_submit'),
);
/** Boleh hapus draf. */
const canHapus = computed(
  () => planEnabled.value && form.plan_item_status === 'draft' && formMode.value === 'edit' && can('plan_delete'),
);
/** Pagu terkunci bila saldo sudah terpakai. */
const paguLocked = computed(() => {
  if (formMode.value !== 'edit') return false;
  if (form.plan_item_pagu == null || form.plan_item_saldo == null) return false;
  return Number(form.plan_item_pagu) !== Number(form.plan_item_saldo);
});

/** Label tombol list: Final hanya dilihat. */
function isFinalRow(row) {
  return String(row?.plan_item_status) === 'final';
}

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status bahasa Indonesia. */
function statusLabel(status) {
  const map = { draft: 'Draft', dikirim: 'Dikirim', final: 'Final' };
  return map[status] || status || '—';
}

/** Subjudul dialog: tahun + status. */
const formDialogSubtitle = computed(
  () => `Tahun ${form.plan_tahun || '—'} · ${statusLabel(form.plan_item_status)}`,
);

/** Format uang tampilan. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** DatePicker → YYYY-MM-DD. */
function toIsoDate(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(val).trim();
  return text ? text.slice(0, 10) : null;
}

/** YYYY-MM-DD → Date lokal. */
function fromIsoDate(val) {
  if (!val) return null;
  const text = String(val).slice(0, 10);
  const d = new Date(`${text}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Reset form kosong. */
function resetForm(tahun) {
  form.plan_item_id = null;
  form.plan_tahun = tahun || filterTahun.value || new Date().getFullYear();
  form.plan_item_unit = '';
  form.plan_item_nama = '';
  form.jenis_pengadaan_id = null;
  form.plan_item_lokasi = '';
  form.plan_item_uraian = '';
  form.plan_item_latar_belakang = '';
  form.plan_item_tujuan = '';
  form.plan_item_ruang_lingkup = '';
  form.plan_item_volume = null;
  form.plan_item_satuan = '';
  form.plan_item_sumber_anggaran = '';
  form.plan_item_kode_anggaran = '';
  form.plan_item_pagu = null;
  form.metode_id = null;
  form.plan_item_jenis_kontrak = null;
  form.plan_item_tgl_mulai_pengadaan = null;
  form.plan_item_tgl_target_kontrak = null;
  form.plan_item_tgl_mulai_pelaksanaan = null;
  form.plan_item_tgl_selesai = null;
  form.plan_item_pic = '';
  form.plan_item_unit_kerja = '';
  form.plan_item_catatan = '';
  form.plan_item_status = 'draft';
  form.plan_item_saldo = null;
}

/** Isi form dari baris API. */
function fillForm(row) {
  form.plan_item_id = row.plan_item_id;
  form.plan_tahun = row.plan_tahun;
  form.plan_item_unit = row.plan_item_unit || '';
  form.plan_item_nama = row.plan_item_nama || '';
  form.jenis_pengadaan_id = row.jenis_pengadaan_id || null;
  form.plan_item_lokasi = row.plan_item_lokasi || '';
  form.plan_item_uraian = row.plan_item_uraian || '';
  form.plan_item_latar_belakang = row.plan_item_latar_belakang || '';
  form.plan_item_tujuan = row.plan_item_tujuan || '';
  form.plan_item_ruang_lingkup = row.plan_item_ruang_lingkup || '';
  form.plan_item_volume = row.plan_item_volume != null ? Number(row.plan_item_volume) : null;
  form.plan_item_satuan = row.plan_item_satuan || '';
  form.plan_item_sumber_anggaran = row.plan_item_sumber_anggaran || '';
  form.plan_item_kode_anggaran = row.plan_item_kode_anggaran || '';
  form.plan_item_pagu = row.plan_item_pagu != null ? Number(row.plan_item_pagu) : null;
  form.metode_id = row.metode_id || null;
  form.plan_item_jenis_kontrak = row.plan_item_jenis_kontrak || null;
  form.plan_item_tgl_mulai_pengadaan = fromIsoDate(row.plan_item_tgl_mulai_pengadaan);
  form.plan_item_tgl_target_kontrak = fromIsoDate(row.plan_item_tgl_target_kontrak);
  form.plan_item_tgl_mulai_pelaksanaan = fromIsoDate(row.plan_item_tgl_mulai_pelaksanaan);
  form.plan_item_tgl_selesai = fromIsoDate(row.plan_item_tgl_selesai);
  form.plan_item_pic = row.plan_item_pic || '';
  form.plan_item_unit_kerja = row.plan_item_unit_kerja || '';
  form.plan_item_catatan = row.plan_item_catatan || '';
  form.plan_item_status = row.plan_item_status || 'draft';
  form.plan_item_saldo = row.plan_item_saldo != null ? Number(row.plan_item_saldo) : null;
}

/** Payload simpan ke API. */
function formPayload() {
  return {
    plan_item_id: form.plan_item_id,
    plan_tahun: form.plan_tahun,
    plan_item_unit: form.plan_item_unit,
    plan_item_nama: form.plan_item_nama,
    jenis_pengadaan_id: form.jenis_pengadaan_id,
    plan_item_lokasi: form.plan_item_lokasi,
    plan_item_uraian: form.plan_item_uraian,
    plan_item_latar_belakang: form.plan_item_latar_belakang,
    plan_item_tujuan: form.plan_item_tujuan,
    plan_item_ruang_lingkup: form.plan_item_ruang_lingkup,
    plan_item_volume: form.plan_item_volume,
    plan_item_satuan: form.plan_item_satuan,
    plan_item_sumber_anggaran: form.plan_item_sumber_anggaran,
    plan_item_kode_anggaran: form.plan_item_kode_anggaran,
    plan_item_pagu: form.plan_item_pagu,
    metode_id: form.metode_id,
    plan_item_jenis_kontrak: form.plan_item_jenis_kontrak,
    plan_item_tgl_mulai_pengadaan: toIsoDate(form.plan_item_tgl_mulai_pengadaan),
    plan_item_tgl_target_kontrak: toIsoDate(form.plan_item_tgl_target_kontrak),
    plan_item_tgl_mulai_pelaksanaan: toIsoDate(form.plan_item_tgl_mulai_pelaksanaan),
    plan_item_tgl_selesai: toIsoDate(form.plan_item_tgl_selesai),
    plan_item_pic: form.plan_item_pic,
    plan_item_unit_kerja: form.plan_item_unit_kerja,
    plan_item_catatan: form.plan_item_catatan,
  };
}

/** Muat picklist jenis, metode, dan jenis kontrak. */
async function loadPicklists() {
  if (
    !can('plan_jenis_picklist') &&
    !can('plan_metode_picklist') &&
    !can('plan_jenis_kontrak_picklist')
  ) {
    return;
  }
  try {
    const [jenisRes, metodeRes, kontrakRes] = await Promise.all([
      can('plan_jenis_picklist')
        ? module(MODULE_ID, 'plan', 'jenis_picklist', {})
        : Promise.resolve({ result: [] }),
      can('plan_metode_picklist')
        ? module(MODULE_ID, 'plan', 'metode_picklist', {})
        : Promise.resolve({ result: [] }),
      can('plan_jenis_kontrak_picklist')
        ? module(MODULE_ID, 'plan', 'jenis_kontrak_picklist', {})
        : Promise.resolve({ result: [] }),
    ]);
    jenisOptions.value = unwrapList(jenisRes.result).map((r) => ({
      label: r.jenis_pengadaan_nama,
      value: r.jenis_pengadaan_id,
    }));
    metodeOptions.value = unwrapList(metodeRes.result).map((r) => ({
      label: r.metode_nama || r.metode_kode,
      value: r.metode_id,
    }));
    const kontrakBase = unwrapList(kontrakRes.result).map((r) => ({
      label: r.jenis_kontrak,
      value: r.jenis_kontrak_kode,
    }));
    const cur = String(form.plan_item_jenis_kontrak || '').trim();
    jenisKontrakOptions.value =
      cur && !kontrakBase.some((o) => o.value === cur)
        ? [...kontrakBase, { label: cur, value: cur }]
        : kontrakBase;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Muat ringkasan + list. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    await loadList();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Muat daftar paket. */
async function loadList() {
  if (!can('plan_list') && !can('data_list')) {
    rowsData.value = [];
    total.value = 0;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'plan', 'list', {
      page,
      limit: limit.value,
      plan_tahun: filterTahun.value || undefined,
      keyword: keyword.value || undefined,
    });
    rowsData.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    if (res.summary) {
      summary.value = { ...(summary.value || {}), ...res.summary, plan_enabled: res.summary.plan_type !== 'none' };
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Terapkan filter & reload dari halaman 1. */
async function applyFilter() {
  first.value = 0;
  await loadList();
}

/** Paginator. */
function onPage(e) {
  onPaginatorPage(e);
  loadList();
}

/** Buka dialog paket baru (daftar tetap di belakang). */
async function openCreate() {
  formMode.value = 'create';
  resetForm(filterTahun.value);
  formError.value = '';
  formDialogKey.value += 1;
  await loadPicklists();
  showForm.value = true;
}

/** Buka dialog paket existing. */
async function openForm(row) {
  formLoading.value = true;
  formError.value = '';
  try {
    const res = await module(MODULE_ID, 'plan', 'get', { plan_item_id: row.plan_item_id });
    const detail = res?.result ?? res;
    fillForm(detail);
    await loadPicklists();
    formMode.value = 'edit';
    formDialogKey.value += 1;
    showForm.value = true;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    formLoading.value = false;
  }
}

/** Tutup dialog (daftar dimuat ulang lewat watch). */
function closeForm() {
  showForm.value = false;
}

/** Simpan draf / perubahan. */
async function savePaket() {
  if (!canSave.value) return;
  saving.value = true;
  formError.value = '';
  try {
    const payload = formPayload();
    if (formMode.value === 'create') {
      const res = await module(MODULE_ID, 'plan', 'insert', payload);
      const id = res?.result?.plan_item_id ?? res?.plan_item_id;
      toast.success(res?.message || 'Paket disimpan.');
      if (id) {
        form.plan_item_id = id;
        form.plan_item_status = 'draft';
        form.plan_item_saldo = form.plan_item_pagu;
        formMode.value = 'edit';
        loadList();
      } else {
        closeForm();
      }
    } else {
      const res = await module(MODULE_ID, 'plan', 'update', payload);
      toast.success(res?.message || 'Paket diperbarui.');
      loadList();
    }
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Kirim draf menjadi dikirim. */
async function kirimPaket() {
  const ok = await confirm('Kirim paket ini? Setelah dikirim, paket dapat dipilih di request.');
  if (!ok) return;
  saving.value = true;
  formError.value = '';
  try {
    await savePaketIfDirty();
    const res = await module(MODULE_ID, 'plan', 'submit', { plan_item_id: form.plan_item_id });
    toast.success(res?.message || 'Paket dikirim.');
    form.plan_item_status = 'dikirim';
    loadList();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

/** Simpan dulu sebelum kirim agar isian terbaru terkirim. */
async function savePaketIfDirty() {
  if (!canSave.value || formMode.value !== 'edit') return;
  await module(MODULE_ID, 'plan', 'update', formPayload());
}

/** Hapus draf. */
async function hapusPaket() {
  const ok = await confirmDelete('Hapus paket draf ini?');
  if (!ok) return;
  saving.value = true;
  formError.value = '';
  try {
    await module(MODULE_ID, 'plan', 'delete', { plan_item_id: form.plan_item_id });
    toast.success('Paket dihapus.');
    closeForm();
  } catch (e) {
    formError.value = formatUserFacingError(e);
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  boot();
});

/** Tutup via X / mask: bersihkan error dan muat ulang daftar. */
watch(showForm, (visible, wasVisible) => {
  if (wasVisible && !visible) {
    formError.value = '';
    loadList();
  }
});
</script>

<template>
  <div class="module-plan">
    <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>

    <EprocDomainCard
      title="Plan Umum Pengadaan"
      :description="`Daftar paket ${planTypeLabel} per tahun anggaran.`"
      icon="ti ti-report-analytics"
    >
      <template #actions>
        <Tag v-if="summary" :value="`Tipe: ${planTypeLabel}`" severity="info" />
        <Button
          v-if="can('plan_insert') && planEnabled"
          label="Tambah paket"
          icon="pi pi-plus"
          @click="openCreate"
        />
      </template>

      <Message v-if="summary && !planEnabled" severity="warn" :closable="false">
        Plan dinonaktifkan untuk organisasi ini. Hubungi administrator untuk mengaktifkan RUP, RKAT, atau RKAP.
      </Message>

      <AppTable
        :items="rowsData"
        :loading="loading"
        data-key="plan_item_id"
        :fill-viewport="false"
      >
        <template #toolbar>
          <AppTableToolbar>
            <AppTableSearchBar
              :loading="loading"
              :show-filter="false"
              search-label="Terapkan"
              @search="applyFilter"
            >
              <template #search>
                <InputNumber
                  v-model="filterTahun"
                  input-id="er-tahun"
                  :use-grouping="false"
                  placeholder="Tahun"
                  class="w-8rem"
                  aria-label="Tahun anggaran"
                  @keydown.enter="applyFilter"
                />
                <InputText
                  v-model="keyword"
                  placeholder="Cari nama paket…"
                  aria-label="Cari nama paket"
                  @keydown.enter="applyFilter"
                />
              </template>
              <template #actions>
                <Button
                  icon="pi pi-refresh"
                  severity="secondary"
                  text
                  aria-label="Muat ulang"
                  :loading="loading"
                  @click="loadList"
                />
              </template>
            </AppTableSearchBar>
          </AppTableToolbar>
        </template>
        <template #empty>
          <div class="er-empty">
            <img :src="emptyTableImg" alt="" />
            <span>Belum ada paket untuk tahun ini.</span>
          </div>
        </template>
        <Column field="plan_item_nama" header="Nama paket" />
        <Column field="plan_item_unit" header="Unit pengusul">
          <template #body="{ data }">{{ data.plan_item_unit || '—' }}</template>
        </Column>
        <Column field="jenis_pengadaan_nama" header="Jenis">
          <template #body="{ data }">{{ data.jenis_pengadaan_nama || '—' }}</template>
        </Column>
        <Column field="metode_nama" header="Metode">
          <template #body="{ data }">{{ data.metode_nama || '—' }}</template>
        </Column>
        <Column field="plan_item_pagu" header="Pagu" style="width: 9rem">
          <template #body="{ data }">
            <div class="er-money">{{ money(data.plan_item_pagu) }}</div>
          </template>
        </Column>
        <Column field="plan_item_status" header="Status" style="width: 8rem">
          <template #body="{ data }">
            <Tag
              :value="statusLabel(data.plan_item_status)"
              :severity="statusSeverity[data.plan_item_status] || 'secondary'"
            />
          </template>
        </Column>
        <Column header="" style="width: 6rem">
          <template #body="{ data }">
            <Button
              v-if="can('plan_get')"
              :label="isFinalRow(data) ? 'Lihat' : 'Ubah'"
              size="small"
              text
              @click="openForm(data)"
            />
          </template>
        </Column>
        <template #footer>
          <AppPaginatorBar
            :first="first"
            :rows="limit"
            :total-records="total"
            :rows-per-page-options="rowsPerPageOptions"
            @page="onPage"
          />
        </template>
      </AppTable>
    </EprocDomainCard>

    <AppModalDialog
      :key="formDialogKey"
      v-model:visible="showForm"
      :title="formMode === 'create' ? 'Paket plan baru' : form.plan_item_nama || 'Paket plan'"
      :subtitle="formDialogSubtitle"
      icon="pi pi-file"
      variant="primary"
      size="form"
      maximizable
    >
      <AppPageAlert v-if="formError">{{ formError }}</AppPageAlert>

      <Message v-if="isFinal" severity="info" :closable="false" class="mb-3">
        Paket final tidak dapat diubah.
      </Message>
      <Message v-else-if="paguLocked" severity="info" :closable="false" class="mb-3">
        Pagu tidak dapat diubah karena sudah terikat request.
      </Message>

      <fieldset class="er-block" :disabled="isFinal">
        <legend>A. Informasi umum</legend>
        <div class="er-form-grid">
          <div class="er-field">
            <label for="er-tahun-form">Tahun anggaran</label>
            <InputNumber
              id="er-tahun-form"
              v-model="form.plan_tahun"
              :use-grouping="false"
              fluid
              :disabled="formMode === 'edit' || isFinal"
            />
          </div>
          <div class="er-field">
            <label for="er-unit">Unit pengusul</label>
            <InputText id="er-unit" v-model="form.plan_item_unit" fluid :disabled="isFinal" />
          </div>
          <div class="er-field er-span-2">
            <label for="er-nama">Nama paket</label>
            <InputText id="er-nama" v-model="form.plan_item_nama" fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-jenis">Jenis pengadaan</label>
            <Select
              id="er-jenis"
              v-model="form.jenis_pengadaan_id"
              :options="jenisOptions"
              option-label="label"
              option-value="value"
              placeholder="Pilih jenis"
              fluid
              filter
              show-clear
              :disabled="isFinal"
            />
          </div>
          <div class="er-field">
            <label for="er-lokasi">Lokasi</label>
            <InputText id="er-lokasi" v-model="form.plan_item_lokasi" fluid :disabled="isFinal" />
          </div>
        </div>
      </fieldset>

      <fieldset class="er-block" :disabled="isFinal">
        <legend>B. Kebutuhan</legend>
        <div class="er-form-grid">
          <div class="er-field er-span-2">
            <label for="er-uraian">Uraian singkat</label>
            <Textarea id="er-uraian" v-model="form.plan_item_uraian" rows="2" auto-resize fluid :disabled="isFinal" />
          </div>
          <div class="er-field er-span-2">
            <label for="er-latar">Latar belakang</label>
            <Textarea id="er-latar" v-model="form.plan_item_latar_belakang" rows="2" auto-resize fluid :disabled="isFinal" />
          </div>
          <div class="er-field er-span-2">
            <label for="er-tujuan">Tujuan</label>
            <Textarea id="er-tujuan" v-model="form.plan_item_tujuan" rows="2" auto-resize fluid :disabled="isFinal" />
          </div>
          <div class="er-field er-span-2">
            <label for="er-lingkup">Ruang lingkup</label>
            <Textarea id="er-lingkup" v-model="form.plan_item_ruang_lingkup" rows="3" auto-resize fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-vol">Volume</label>
            <InputNumber id="er-vol" v-model="form.plan_item_volume" :min="0" fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-satuan">Satuan</label>
            <InputText id="er-satuan" v-model="form.plan_item_satuan" fluid :disabled="isFinal" />
          </div>
        </div>
      </fieldset>

      <fieldset class="er-block" :disabled="isFinal">
        <legend>C. Anggaran</legend>
        <div class="er-form-grid">
          <div class="er-field">
            <label for="er-sumber">Sumber anggaran</label>
            <InputText id="er-sumber" v-model="form.plan_item_sumber_anggaran" fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-kode">Kode anggaran</label>
            <InputText id="er-kode" v-model="form.plan_item_kode_anggaran" fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-pagu">Pagu anggaran</label>
            <InputNumber
              id="er-pagu"
              v-model="form.plan_item_pagu"
              mode="currency"
              currency="IDR"
              locale="id-ID"
              :min="0"
              fluid
              :disabled="paguLocked || isFinal"
            />
          </div>
        </div>
      </fieldset>

      <fieldset class="er-block" :disabled="isFinal">
        <legend>D. Plan pengadaan</legend>
        <div class="er-form-grid">
          <div class="er-field">
            <label for="er-metode">Metode pengadaan</label>
            <Select
              id="er-metode"
              v-model="form.metode_id"
              :options="metodeOptions"
              option-label="label"
              option-value="value"
              placeholder="Pilih metode"
              fluid
              filter
              show-clear
              :disabled="isFinal"
            />
          </div>
          <div class="er-field">
            <label for="er-kontrak">Jenis kontrak</label>
            <Select
              id="er-kontrak"
              v-model="form.plan_item_jenis_kontrak"
              :options="jenisKontrakOptions"
              option-label="label"
              option-value="value"
              placeholder="Pilih"
              fluid
              show-clear
              :disabled="isFinal"
            />
          </div>
          <div class="er-field">
            <label for="er-tgl-mulai">Plan mulai pengadaan</label>
            <DatePicker id="er-tgl-mulai" v-model="form.plan_item_tgl_mulai_pengadaan" date-format="dd/mm/yy" show-icon fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-tgl-kontrak">Target kontrak</label>
            <DatePicker id="er-tgl-kontrak" v-model="form.plan_item_tgl_target_kontrak" date-format="dd/mm/yy" show-icon fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-tgl-laksana">Plan pelaksanaan</label>
            <DatePicker id="er-tgl-laksana" v-model="form.plan_item_tgl_mulai_pelaksanaan" date-format="dd/mm/yy" show-icon fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-tgl-selesai">Target selesai</label>
            <DatePicker id="er-tgl-selesai" v-model="form.plan_item_tgl_selesai" date-format="dd/mm/yy" show-icon fluid :disabled="isFinal" />
          </div>
        </div>
      </fieldset>

      <fieldset class="er-block" :disabled="isFinal">
        <legend>E. Penanggung jawab</legend>
        <div class="er-form-grid">
          <div class="er-field">
            <label for="er-pic">PIC</label>
            <InputText id="er-pic" v-model="form.plan_item_pic" fluid :disabled="isFinal" />
          </div>
          <div class="er-field">
            <label for="er-ukerja">Unit kerja</label>
            <InputText id="er-ukerja" v-model="form.plan_item_unit_kerja" fluid :disabled="isFinal" />
          </div>
          <div class="er-field er-span-2">
            <label for="er-catatan">Catatan</label>
            <Textarea id="er-catatan" v-model="form.plan_item_catatan" rows="2" auto-resize fluid :disabled="isFinal" />
          </div>
        </div>
      </fieldset>
      <template #footer>
        <Button label="Tutup" severity="secondary" outlined @click="closeForm" />
        <Button
          v-if="canHapus"
          label="Hapus"
          icon="pi pi-trash"
          severity="danger"
          outlined
          :loading="saving"
          @click="hapusPaket"
        />
        <Button
          v-if="canSave"
          label="Simpan"
          icon="pi pi-check"
          :loading="saving || formLoading"
          @click="savePaket"
        />
        <Button
          v-if="canKirim"
          label="Kirim"
          icon="pi pi-send"
          :loading="saving"
          @click="kirimPaket"
        />
      </template>
    </AppModalDialog>
  </div>
</template>
