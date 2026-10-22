<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import IconField from 'primevue/iconfield';
import InputIcon from 'primevue/inputicon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppTable from '@/components/ui/AppTable.vue';
import AppTableToolbar from '@/components/ui/AppTableToolbar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import EprocDomainCard from '../_shared/EprocDomainCard.vue';
import './prakondisi.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'prakondisi';

// Dispatcher API + RBAC + toast + formatter
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatCurrency } = useUtils();
/** Paginasi tabel dari Konfigurasi Tampilan. */
const { first, limit, rowsPerPageOptions, onPaginatorPage } = useFwTablePagination();

// ============================================================
// LOCAL STATE
// ============================================================
/** Error muat halaman. */
const pageError = ref('');
/** Sedang memuat list. */
const loading = ref(false);
/** Tab aktif: prinsip | anggaran. */
const activeTab = ref('prinsip');
/** Meta flag dari data_list. */
const flags = ref({ prinsip_enabled: false, anggaran_enabled: false });
/** Baris prinsip halaman ini. */
const prinsipRows = ref([]);
/** Total record prinsip. */
const prinsipTotal = ref(0);
/** Baris anggaran halaman ini. */
const anggaranRows = ref([]);
/** Total record anggaran. */
const anggaranTotal = ref(0);
/** Keyword filter aktif. */
const keyword = ref('');
/** Dialog form entitas. */
const showForm = ref(false);
/** Mode form: create | edit. */
const formMode = ref('create');
/** Saving flag modal. */
const saving = ref(false);
/** Dialog dokumen. */
const showDokumenForm = ref(false);
/** Mode dokumen: create | edit. */
const dokumenFormMode = ref('create');

/** Form izin prinsip. */
const prinsipForm = reactive({
  prinsip_id: null,
  unit_id: '',
  prinsip_judul: '',
  prinsip_deskripsi: '',
  prinsip_lokasi: '',
  prinsip_pagu: null,
  prinsip_status: 'draft',
  dokumen: [],
});

/** Form persetujuan anggaran. */
const anggaranForm = reactive({
  anggaran_id: null,
  unit_id: '',
  anggaran_judul: '',
  anggaran_deskripsi: '',
  anggaran_nilai: null,
  anggaran_status: 'draft',
  dokumen: [],
});

/** Form lampiran dokumen. */
const dokumenForm = reactive({
  prinsip_dokumen_id: null,
  anggaran_dokumen_id: null,
  jenis: '',
  url: '',
  nama: '',
});

/** Opsi severity Tag status. */
const statusSeverity = {
  draft: 'secondary',
  koreksi: 'warn',
  menunggu_approval: 'info',
  ditandatangani: 'success',
  rejected: 'danger',
};

/** Tab prinsip aktif menurut flag. */
const prinsipEnabled = computed(() => Boolean(flags.value?.prinsip_enabled));
/** Tab anggaran aktif menurut flag. */
const anggaranEnabled = computed(() => Boolean(flags.value?.anggaran_enabled));
/** Entitas aktif sesuai tab. */
const isPrinsipTab = computed(() => activeTab.value === 'prinsip');
/** Boleh submit entitas aktif. */
const canSubmitActive = computed(() => {
  if (isPrinsipTab.value) {
    return prinsipEnabled.value && can('prinsip_submit');
  }
  return anggaranEnabled.value && can('anggaran_submit');
});
/** Boleh insert entitas aktif. */
const canInsertActive = computed(() => {
  if (isPrinsipTab.value) {
    return prinsipEnabled.value && can('prinsip_insert');
  }
  return anggaranEnabled.value && can('anggaran_insert');
});
/** Boleh update entitas aktif. */
const canUpdateActive = computed(() => {
  if (isPrinsipTab.value) {
    return prinsipEnabled.value && can('prinsip_update');
  }
  return anggaranEnabled.value && can('anggaran_update');
});
/** Form entitas aktif dapat diedit. */
const formEditable = computed(() => {
  const status = isPrinsipTab.value ? prinsipForm.prinsip_status : anggaranForm.anggaran_status;
  return status === 'draft' || status === 'koreksi';
});

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Label status bahasa Indonesia. */
function statusLabel(status) {
  const map = {
    draft: 'Draf',
    koreksi: 'Koreksi',
    menunggu_approval: 'Menunggu approval',
    ditandatangani: 'Ditandatangani',
    rejected: 'Ditolak',
  };
  return map[status] || status || '—';
}

/** Format uang tampilan. */
function money(val) {
  if (val === null || val === undefined || val === '') return '—';
  try {
    return formatCurrency(Number(val));
  } catch {
    return String(val);
  }
}

/** Muat meta flag modul. */
async function loadFlags() {
  const res = await module(MODULE_ID, 'data', 'list', {});
  const data = res?.result ?? res;
  flags.value = {
    prinsip_enabled: Boolean(data?.prinsip_enabled),
    anggaran_enabled: Boolean(data?.anggaran_enabled),
  };
}

/** Muat daftar sesuai tab aktif. */
async function loadList() {
  const isPrinsip = isPrinsipTab.value;
  const listAction = isPrinsip ? 'prinsip_list' : 'anggaran_list';
  const listOption = isPrinsip ? 'prinsip' : 'anggaran';

  if (!can(listAction) && !can('data_list')) {
    if (isPrinsip) {
      prinsipRows.value = [];
      prinsipTotal.value = 0;
    } else {
      anggaranRows.value = [];
      anggaranTotal.value = 0;
    }
    return;
  }

  loading.value = true;
  pageError.value = '';
  try {
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, listOption, 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value || undefined,
    });
    const list = unwrapList(res.result);
    const total = Number(res.total ?? res.result?.total ?? 0);
    if (isPrinsip) {
      prinsipRows.value = list;
      prinsipTotal.value = total;
    } else {
      anggaranRows.value = list;
      anggaranTotal.value = total;
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Boot halaman. */
async function boot() {
  pageError.value = '';
  loading.value = true;
  try {
    await loadFlags();
    await loadList();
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

/** Reset form prinsip. */
function resetPrinsipForm() {
  prinsipForm.prinsip_id = null;
  prinsipForm.unit_id = '';
  prinsipForm.prinsip_judul = '';
  prinsipForm.prinsip_deskripsi = '';
  prinsipForm.prinsip_lokasi = '';
  prinsipForm.prinsip_pagu = null;
  prinsipForm.prinsip_status = 'draft';
  prinsipForm.dokumen = [];
}

/** Reset form anggaran. */
function resetAnggaranForm() {
  anggaranForm.anggaran_id = null;
  anggaranForm.unit_id = '';
  anggaranForm.anggaran_judul = '';
  anggaranForm.anggaran_deskripsi = '';
  anggaranForm.anggaran_nilai = null;
  anggaranForm.anggaran_status = 'draft';
  anggaranForm.dokumen = [];
}

/** Buka dialog buat entitas. */
function openCreate() {
  formMode.value = 'create';
  if (isPrinsipTab.value) {
    resetPrinsipForm();
  } else {
    resetAnggaranForm();
  }
  showForm.value = true;
}

/** Muat detail entitas ke form. */
async function openEdit(row) {
  formMode.value = 'edit';
  pageError.value = '';
  try {
    const option = isPrinsipTab.value ? 'prinsip' : 'anggaran';
    const idField = isPrinsipTab.value ? 'prinsip_id' : 'anggaran_id';
    const res = await module(MODULE_ID, option, 'get', { [idField]: row[idField] });
    const data = res?.result ?? res;
    if (isPrinsipTab.value) {
      prinsipForm.prinsip_id = data.prinsip_id;
      prinsipForm.unit_id = data.unit_id || '';
      prinsipForm.prinsip_judul = data.prinsip_judul || '';
      prinsipForm.prinsip_deskripsi = data.prinsip_deskripsi || '';
      prinsipForm.prinsip_lokasi = data.prinsip_lokasi || '';
      prinsipForm.prinsip_pagu = data.prinsip_pagu != null ? Number(data.prinsip_pagu) : null;
      prinsipForm.prinsip_status = data.prinsip_status || 'draft';
      prinsipForm.dokumen = Array.isArray(data.dokumen) ? data.dokumen : [];
    } else {
      anggaranForm.anggaran_id = data.anggaran_id;
      anggaranForm.unit_id = data.unit_id || '';
      anggaranForm.anggaran_judul = data.anggaran_judul || '';
      anggaranForm.anggaran_deskripsi = data.anggaran_deskripsi || '';
      anggaranForm.anggaran_nilai = data.anggaran_nilai != null ? Number(data.anggaran_nilai) : null;
      anggaranForm.anggaran_status = data.anggaran_status || 'draft';
      anggaranForm.dokumen = Array.isArray(data.dokumen) ? data.dokumen : [];
    }
    showForm.value = true;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  }
}

/** Simpan entitas create/edit. */
async function saveForm() {
  saving.value = true;
  try {
    const option = isPrinsipTab.value ? 'prinsip' : 'anggaran';
    if (formMode.value === 'create') {
      const payload = isPrinsipTab.value
        ? {
            unit_id: prinsipForm.unit_id || null,
            prinsip_judul: prinsipForm.prinsip_judul,
            prinsip_deskripsi: prinsipForm.prinsip_deskripsi || null,
            prinsip_lokasi: prinsipForm.prinsip_lokasi || null,
            prinsip_pagu: prinsipForm.prinsip_pagu,
          }
        : {
            unit_id: anggaranForm.unit_id || null,
            anggaran_judul: anggaranForm.anggaran_judul,
            anggaran_deskripsi: anggaranForm.anggaran_deskripsi || null,
            anggaran_nilai: anggaranForm.anggaran_nilai,
          };
      const res = await module(MODULE_ID, option, 'insert', payload);
      toast.success(res?.message || 'Data berhasil dibuat.');
      showForm.value = false;
    } else {
      const payload = isPrinsipTab.value
        ? {
            prinsip_id: prinsipForm.prinsip_id,
            unit_id: prinsipForm.unit_id || null,
            prinsip_judul: prinsipForm.prinsip_judul,
            prinsip_deskripsi: prinsipForm.prinsip_deskripsi || null,
            prinsip_lokasi: prinsipForm.prinsip_lokasi || null,
            prinsip_pagu: prinsipForm.prinsip_pagu,
          }
        : {
            anggaran_id: anggaranForm.anggaran_id,
            unit_id: anggaranForm.unit_id || null,
            anggaran_judul: anggaranForm.anggaran_judul,
            anggaran_deskripsi: anggaranForm.anggaran_deskripsi || null,
            anggaran_nilai: anggaranForm.anggaran_nilai,
          };
      const res = await module(MODULE_ID, option, 'update', payload);
      toast.success(res?.message || 'Data berhasil diperbarui.');
      showForm.value = false;
    }
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Ajukan approval entitas di form. */
async function submitEntity() {
  const option = isPrinsipTab.value ? 'prinsip' : 'anggaran';
  const idField = isPrinsipTab.value ? 'prinsip_id' : 'anggaran_id';
  const entityId = isPrinsipTab.value ? prinsipForm.prinsip_id : anggaranForm.anggaran_id;
  if (!entityId) return;

  const ok = await confirm(
    'Ajukan persetujuan?',
    isPrinsipTab.value
      ? 'Izin prinsip akan dikirim ke alur persetujuan.'
      : 'Persetujuan anggaran akan dikirim ke alur persetujuan.',
  );
  if (!ok) return;

  saving.value = true;
  try {
    const res = await module(MODULE_ID, option, 'submit', { [idField]: entityId });
    toast.success(res?.message || 'Data diajukan.');
    showForm.value = false;
    await loadList();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka dialog tambah dokumen. */
function openDokumenCreate() {
  dokumenFormMode.value = 'create';
  dokumenForm.prinsip_dokumen_id = null;
  dokumenForm.anggaran_dokumen_id = null;
  dokumenForm.jenis = '';
  dokumenForm.url = '';
  dokumenForm.nama = '';
  showDokumenForm.value = true;
}

/** Buka dialog ubah dokumen. */
function openDokumenEdit(doc) {
  dokumenFormMode.value = 'edit';
  if (isPrinsipTab.value) {
    dokumenForm.prinsip_dokumen_id = doc.prinsip_dokumen_id;
    dokumenForm.jenis = doc.prinsip_dokumen_jenis || '';
    dokumenForm.url = doc.prinsip_dokumen_url || '';
    dokumenForm.nama = doc.prinsip_dokumen_nama || '';
  } else {
    dokumenForm.anggaran_dokumen_id = doc.anggaran_dokumen_id;
    dokumenForm.jenis = doc.anggaran_dokumen_jenis || '';
    dokumenForm.url = doc.anggaran_dokumen_url || '';
    dokumenForm.nama = doc.anggaran_dokumen_nama || '';
  }
  showDokumenForm.value = true;
}

/** Simpan dokumen. */
async function saveDokumen() {
  const entityId = isPrinsipTab.value ? prinsipForm.prinsip_id : anggaranForm.anggaran_id;
  if (!entityId) return;

  saving.value = true;
  try {
    const option = isPrinsipTab.value ? 'prinsip_dokumen' : 'anggaran_dokumen';
    const idField = isPrinsipTab.value ? 'prinsip_id' : 'anggaran_id';
    const payload = isPrinsipTab.value
      ? {
          prinsip_id: entityId,
          prinsip_dokumen_id: dokumenForm.prinsip_dokumen_id,
          prinsip_dokumen_jenis: dokumenForm.jenis,
          prinsip_dokumen_url: dokumenForm.url,
          prinsip_dokumen_nama: dokumenForm.nama || null,
        }
      : {
          anggaran_id: entityId,
          anggaran_dokumen_id: dokumenForm.anggaran_dokumen_id,
          anggaran_dokumen_jenis: dokumenForm.jenis,
          anggaran_dokumen_url: dokumenForm.url,
          anggaran_dokumen_nama: dokumenForm.nama || null,
        };
    const res = await module(MODULE_ID, option, 'upsert', payload);
    toast.success(res?.message || 'Dokumen disimpan.');

    const getRes = await module(MODULE_ID, isPrinsipTab.value ? 'prinsip' : 'anggaran', 'get', {
      [idField]: entityId,
    });
    const data = getRes?.result ?? getRes;
    if (isPrinsipTab.value) {
      prinsipForm.dokumen = Array.isArray(data.dokumen) ? data.dokumen : [];
      prinsipForm.prinsip_status = data.prinsip_status || prinsipForm.prinsip_status;
    } else {
      anggaranForm.dokumen = Array.isArray(data.dokumen) ? data.dokumen : [];
      anggaranForm.anggaran_status = data.anggaran_status || anggaranForm.anggaran_status;
    }
    showDokumenForm.value = false;
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Hapus dokumen. */
async function deleteDokumen(doc) {
  const entityId = isPrinsipTab.value ? prinsipForm.prinsip_id : anggaranForm.anggaran_id;
  if (!entityId) return;

  const ok = await confirm('Hapus dokumen?', 'Lampiran akan dihapus permanen.');
  if (!ok) return;

  saving.value = true;
  try {
    const option = isPrinsipTab.value ? 'prinsip_dokumen' : 'anggaran_dokumen';
    const idField = isPrinsipTab.value ? 'prinsip_dokumen_id' : 'anggaran_dokumen_id';
    const res = await module(MODULE_ID, option, 'delete', { [idField]: doc[idField] });
    toast.success(res?.message || 'Dokumen dihapus.');

    const getRes = await module(MODULE_ID, isPrinsipTab.value ? 'prinsip' : 'anggaran', 'get', {
      [isPrinsipTab.value ? 'prinsip_id' : 'anggaran_id']: entityId,
    });
    const data = getRes?.result ?? getRes;
    if (isPrinsipTab.value) {
      prinsipForm.dokumen = Array.isArray(data.dokumen) ? data.dokumen : [];
    } else {
      anggaranForm.dokumen = Array.isArray(data.dokumen) ? data.dokumen : [];
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Dokumen aktif sesuai tab. */
const activeDokumen = computed(() =>
  isPrinsipTab.value ? prinsipForm.dokumen : anggaranForm.dokumen,
);

/** Ganti halaman paginator. */
async function onPage(event) {
  onPaginatorPage(event);
  await loadList();
}

watch(activeTab, () => {
  first.value = 0;
  void loadList();
});

onMounted(() => {
  boot();
});
</script>

<template>
  <div class="module-prakondisi" :class="{ 'fw-dialog-host': showForm || showDokumenForm }">
    <EprocDomainCard
      title="Prakondisi Pengadaan"
      description="Kelola izin prinsip dan persetujuan anggaran sebelum usulan pengadaan."
      icon="ti ti-file-check"
    >
      <template #actions>
        <Tag
          v-if="!prinsipEnabled"
          value="Izin prinsip nonaktif"
          severity="warn"
        />
        <Tag
          v-if="!anggaranEnabled"
          value="Anggaran nonaktif"
          severity="warn"
        />
        <Button
          v-if="canInsertActive"
          label="Buat baru"
          icon="pi pi-plus"
          size="small"
          @click="openCreate"
        />
      </template>

      <AppPageAlert v-if="pageError" class="mb-3">{{ pageError }}</AppPageAlert>

      <Tabs v-model:value="activeTab">
        <TabList>
          <Tab value="prinsip">
            <span class="inline-flex align-items-center gap-2">
              <i class="pi pi-file-check" aria-hidden="true" />
              Izin Prinsip
            </span>
          </Tab>
          <Tab value="anggaran">
            <span class="inline-flex align-items-center gap-2">
              <i class="pi pi-wallet" aria-hidden="true" />
              Persetujuan Anggaran
            </span>
          </Tab>
        </TabList>

        <TabPanels>
          <TabPanel value="prinsip">
            <Message v-if="!prinsipEnabled" severity="warn" :closable="false" class="mb-3">
              Fitur izin prinsip nonaktif untuk organisasi ini. Aktifkan di Konfigurasi Mesin Pengadaan
              bila diperlukan.
            </Message>

            <AppTable
              :items="prinsipRows"
              :loading="loading"
              data-key="prinsip_id"
              :fill-viewport="false"
            >
              <template #toolbar>
                <AppTableToolbar>
                  <AppTableSearchBar :loading="loading" :show-filter="false" @search="applyFilter">
                    <template #search>
                      <IconField>
                        <InputIcon class="pi pi-search" />
                        <InputText
                          id="prk-kw-prinsip"
                          v-model="keyword"
                          size="small"
                          placeholder="Judul, lokasi, unit…"
                          style="min-width: 12rem; max-width: 22rem"
                          @keyup.enter="applyFilter"
                        />
                      </IconField>
                    </template>
                    <template #actions>
                      <Button
                        icon="pi pi-refresh"
                        severity="secondary"
                        outlined
                        rounded
                        size="small"
                        aria-label="Muat ulang"
                        :loading="loading"
                        @click="loadList"
                      />
                    </template>
                  </AppTableSearchBar>
                </AppTableToolbar>
              </template>
              <template #empty>
                <div class="prk-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada data izin prinsip.</p>
                    </div>
              </template>
              <Column field="prinsip_judul" header="Judul">
                <template #body="{ data }">
                  <AppHighlightText :text="data.prinsip_judul" :keyword="keyword" />
                </template>
              </Column>
              <Column field="unit_id" header="Unit" style="width: 6rem">
                <template #body="{ data }">{{ data.unit_id || '—' }}</template>
              </Column>
              <Column field="prinsip_pagu" header="Pagu" style="width: 9rem">
                <template #body="{ data }">{{ money(data.prinsip_pagu) }}</template>
              </Column>
              <Column field="prinsip_status" header="Status" style="width: 10rem">
                <template #body="{ data }">
                  <Tag
                    :value="statusLabel(data.prinsip_status)"
                    :severity="statusSeverity[data.prinsip_status] || 'secondary'"
                  />
                </template>
              </Column>
              <Column header="" style="width: 5rem">
                <template #body="{ data }">
                  <Button
                    v-if="can('prinsip_get')"
                    label="Ubah"
                    size="small"
                    text
                    @click="openEdit(data)"
                  />
                </template>
              </Column>
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="prinsipTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>

          <TabPanel value="anggaran">
            <Message v-if="!anggaranEnabled" severity="warn" :closable="false" class="mb-3">
              Fitur persetujuan anggaran nonaktif untuk organisasi ini. Aktifkan di Konfigurasi Mesin
              Pengadaan bila diperlukan.
            </Message>

            <AppTable
              :items="anggaranRows"
              :loading="loading"
              data-key="anggaran_id"
              :fill-viewport="false"
            >
              <template #toolbar>
                <AppTableToolbar>
                  <AppTableSearchBar :loading="loading" :show-filter="false" @search="applyFilter">
                    <template #search>
                      <IconField>
                        <InputIcon class="pi pi-search" />
                        <InputText
                          id="prk-kw-anggaran"
                          v-model="keyword"
                          size="small"
                          placeholder="Judul, unit…"
                          style="min-width: 12rem; max-width: 22rem"
                          @keyup.enter="applyFilter"
                        />
                      </IconField>
                    </template>
                    <template #actions>
                      <Button
                        icon="pi pi-refresh"
                        severity="secondary"
                        outlined
                        rounded
                        size="small"
                        aria-label="Muat ulang"
                        :loading="loading"
                        @click="loadList"
                      />
                    </template>
                  </AppTableSearchBar>
                </AppTableToolbar>
              </template>
              <template #empty>
                <div class="prk-empty">
                      <span class="pl-empty-ico" aria-hidden="true"><i class="pi pi-box"></i></span>
                      <p>Belum ada data persetujuan anggaran.</p>
                    </div>
              </template>
              <Column field="anggaran_judul" header="Judul">
                <template #body="{ data }">
                  <AppHighlightText :text="data.anggaran_judul" :keyword="keyword" />
                </template>
              </Column>
              <Column field="unit_id" header="Unit" style="width: 6rem">
                <template #body="{ data }">{{ data.unit_id || '—' }}</template>
              </Column>
              <Column field="anggaran_nilai" header="Nilai" style="width: 9rem">
                <template #body="{ data }">{{ money(data.anggaran_nilai) }}</template>
              </Column>
              <Column field="anggaran_status" header="Status" style="width: 10rem">
                <template #body="{ data }">
                  <Tag
                    :value="statusLabel(data.anggaran_status)"
                    :severity="statusSeverity[data.anggaran_status] || 'secondary'"
                  />
                </template>
              </Column>
              <Column header="" style="width: 5rem">
                <template #body="{ data }">
                  <Button
                    v-if="can('anggaran_get')"
                    label="Ubah"
                    size="small"
                    text
                    @click="openEdit(data)"
                  />
                </template>
              </Column>
              <template #footer>
                <AppPaginatorBar
                  :first="first"
                  :rows="limit"
                  :total-records="anggaranTotal"
                  :rows-per-page-options="rowsPerPageOptions"
                  @page="onPage"
                />
              </template>
            </AppTable>
          </TabPanel>
        </TabPanels>
      </Tabs>
    </EprocDomainCard>

    <!-- Form entitas -->
    <AppModalDialog
      v-model:visible="showForm"
      variant="primary"
      :icon="isPrinsipTab ? 'pi pi-file-check' : 'pi pi-wallet'"
      :title="formMode === 'create'
        ? (isPrinsipTab ? 'Buat izin prinsip' : 'Buat persetujuan anggaran')
        : (isPrinsipTab ? 'Ubah izin prinsip' : 'Ubah persetujuan anggaran')"
      subtitle="Lengkapi data dan lampiran dokumen"
      size="form"
      maximizable
    >
      <template v-if="isPrinsipTab">
        <div class="prk-form-grid prk-form-grid-2">
          <div class="prk-field">
            <label for="pf-judul">Judul *</label>
            <InputText
              id="pf-judul"
              v-model="prinsipForm.prinsip_judul"
              :disabled="!formEditable"
              fluid
            />
          </div>
          <div class="prk-field">
            <label for="pf-unit">Kode unit</label>
            <InputText id="pf-unit" v-model="prinsipForm.unit_id" :disabled="!formEditable" fluid />
          </div>
          <div class="prk-field">
            <label for="pf-lokasi">Lokasi</label>
            <InputText id="pf-lokasi" v-model="prinsipForm.prinsip_lokasi" :disabled="!formEditable" fluid />
          </div>
          <div class="prk-field">
            <label for="pf-pagu">Pagu indikatif</label>
            <InputNumber
              id="pf-pagu"
              v-model="prinsipForm.prinsip_pagu"
              :disabled="!formEditable"
              mode="currency"
              currency="IDR"
              locale="id-ID"
              fluid
            />
          </div>
          <div class="prk-field" style="grid-column: 1 / -1">
            <label for="pf-desk">Deskripsi</label>
            <Textarea
              id="pf-desk"
              v-model="prinsipForm.prinsip_deskripsi"
              :disabled="!formEditable"
              rows="3"
              fluid
            />
          </div>
        </div>
      </template>
      <template v-else>
        <div class="prk-form-grid prk-form-grid-2">
          <div class="prk-field">
            <label for="af-judul">Judul *</label>
            <InputText
              id="af-judul"
              v-model="anggaranForm.anggaran_judul"
              :disabled="!formEditable"
              fluid
            />
          </div>
          <div class="prk-field">
            <label for="af-unit">Kode unit</label>
            <InputText id="af-unit" v-model="anggaranForm.unit_id" :disabled="!formEditable" fluid />
          </div>
          <div class="prk-field">
            <label for="af-nilai">Nilai anggaran</label>
            <InputNumber
              id="af-nilai"
              v-model="anggaranForm.anggaran_nilai"
              :disabled="!formEditable"
              mode="currency"
              currency="IDR"
              locale="id-ID"
              fluid
            />
          </div>
          <div class="prk-field" style="grid-column: 1 / -1">
            <label for="af-desk">Deskripsi</label>
            <Textarea
              id="af-desk"
              v-model="anggaranForm.anggaran_deskripsi"
              :disabled="!formEditable"
              rows="3"
              fluid
            />
          </div>
        </div>
      </template>

      <div v-if="formMode === 'edit'" class="prk-dokumen-section">
        <div class="flex justify-content-between align-items-center mb-2">
          <h3 class="prk-dokumen-title">Dokumen lampiran</h3>
          <Button
            v-if="formEditable && can(isPrinsipTab ? 'prinsip_dokumen_upsert' : 'anggaran_dokumen_upsert')"
            label="Tambah"
            icon="pi pi-plus"
            size="small"
            text
            @click="openDokumenCreate"
          />
        </div>
        <AppTable
          :items="activeDokumen"
          :data-key="isPrinsipTab ? 'prinsip_dokumen_id' : 'anggaran_dokumen_id'"
          :fill-viewport="false"
        >
          <template #empty>
            <span class="text-color-secondary">Belum ada dokumen.</span>
          </template>
          <Column
            :field="isPrinsipTab ? 'prinsip_dokumen_jenis' : 'anggaran_dokumen_jenis'"
            header="Jenis"
          />
          <Column
            :field="isPrinsipTab ? 'prinsip_dokumen_nama' : 'anggaran_dokumen_nama'"
            header="Nama"
          >
            <template #body="{ data }">
              {{ (isPrinsipTab ? data.prinsip_dokumen_nama : data.anggaran_dokumen_nama) || '—' }}
            </template>
          </Column>
          <Column header="" style="width: 7rem">
            <template #body="{ data }">
              <Button
                v-if="formEditable"
                label="Ubah"
                size="small"
                text
                @click="openDokumenEdit(data)"
              />
              <Button
                v-if="formEditable && can(isPrinsipTab ? 'prinsip_dokumen_delete' : 'anggaran_dokumen_delete')"
                icon="pi pi-trash"
                size="small"
                text
                severity="danger"
                aria-label="Hapus dokumen"
                @click="deleteDokumen(data)"
              />
            </template>
          </Column>
        </AppTable>
      </div>

      <template #footer>
        <Button label="Tutup" severity="secondary" outlined @click="showForm = false" />
        <Button
          v-if="canSubmitActive && formMode === 'edit' && formEditable"
          label="Ajukan"
          icon="pi pi-send"
          severity="success"
          :loading="saving"
          @click="submitEntity"
        />
        <Button
          v-if="canUpdateActive && formEditable"
          label="Simpan"
          icon="pi pi-check"
          :loading="saving"
          @click="saveForm"
        />
      </template>
    </AppModalDialog>

    <!-- Form dokumen -->
    <AppModalDialog
      v-model:visible="showDokumenForm"
      variant="info"
      icon="pi pi-paperclip"
      :title="dokumenFormMode === 'create' ? 'Tambah dokumen' : 'Ubah dokumen'"
      size="md"
    >
      <div class="prk-form-grid">
        <div class="prk-field">
          <label for="df-jenis">Jenis *</label>
          <InputText id="df-jenis" v-model="dokumenForm.jenis" fluid />
        </div>
        <div class="prk-field">
          <label for="df-nama">Nama file</label>
          <InputText id="df-nama" v-model="dokumenForm.nama" fluid />
        </div>
        <div class="prk-field">
          <label for="df-url">Tautan / URL *</label>
          <InputText id="df-url" v-model="dokumenForm.url" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showDokumenForm = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="saveDokumen" />
      </template>
    </AppModalDialog>
  </div>
</template>
