<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, reactive, ref } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import InputText from 'primevue/inputtext';
import Password from 'primevue/password';
import Select from 'primevue/select';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import TabPanel from 'primevue/tabpanel';
import TabPanels from 'primevue/tabpanels';
import Tabs from 'primevue/tabs';
import Tag from 'primevue/tag';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import AppPaginatorBar from '@/components/ui/AppPaginatorBar.vue';
import { useApi } from '@/composables/useApi';
import { useFwTablePagination } from '@/composables/useFwTablePagination';
import { useRbac } from '@/composables/useRbac';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './vendor.css';

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'vendor';

// Dispatcher API + RBAC + toast + formatter error
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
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
/** Baris vendor halaman ini. */
const rows = ref([]);
/** Total record server. */
const total = ref(0);
/** Keyword pencarian. */
const keyword = ref('');
/** Filter status. */
const filterStatus = ref(null);
/** Ringkasan data_list. */
const summary = ref(null);
/** Detail vendor aktif. */
const detail = ref(null);
/** Tab detail aktif. */
const detailTab = ref('profil');
/** Loading detail / aksi. */
const detailLoading = ref(false);
/** Dialog registrasi. */
const showInsert = ref(false);
/** Dialog verifikasi. */
const showVerify = ref(false);
/** Dialog blacklist. */
const showBlacklist = ref(false);
/** Dialog skor. */
const showSkor = ref(false);
/** Dialog tiket. */
const showTiket = ref(false);
/** Saving flag modal. */
const saving = ref(false);
/** Dialog blast vendor. */
const showBlast = ref(false);
/** Form blast. */
const blastForm = reactive({ judul: '', pesan: '' });

/** Form registrasi. */
const insertForm = reactive({
  username: '',
  password: '',
  nama: '',
  email: '',
  vendor_nama: '',
  vendor_npwp: '',
  vendor_alamat: '',
  vendor_nib: '',
  vendor_bidang_usaha: '',
});

/** Form verifikasi. */
const verifyForm = reactive({
  decision: 'approved',
  alasan: '',
});

/** Form blacklist. */
const blacklistForm = reactive({
  alasan: '',
  mulai: '',
  selesai: '',
});

/** Form skor. */
const skorForm = reactive({
  predikat: '',
  kualitas: 80,
  ketepatan: 80,
  pelayanan: 80,
});

/** Form tiket. */
const tiketForm = reactive({
  judul: '',
  deskripsi: '',
});

/** Form edit profil. */
const editForm = reactive({
  vendor_nama: '',
  vendor_npwp: '',
  vendor_alamat: '',
  vendor_nib: '',
  vendor_bidang_usaha: '',
  vendor_rekening_bank: '',
});

/** Opsi filter status. */
const statusOptions = [
  { label: 'Semua status', value: null },
  { label: 'Draft', value: 'draft' },
  { label: 'Pending', value: 'pending' },
  { label: 'Aktif', value: 'active' },
  { label: 'Ditolak', value: 'rejected' },
  { label: 'Blacklist', value: 'blacklisted' },
  { label: 'Nonaktif', value: 'deactivated' },
];

/** Opsi keputusan verifikasi. */
const decisionOptions = [
  { label: 'Setujui (aktif)', value: 'approved' },
  { label: 'Tolak', value: 'rejected' },
];

/** Payload list: array langsung atau legacy terbungkus. */
function unwrapList(data) {
  return Array.isArray(data) ? data : (data?.result ?? []);
}

/** Severity Tag dari status vendor. */
function statusSeverity(status) {
  const s = String(status ?? '');
  if (s === 'active') return 'success';
  if (s === 'pending' || s === 'draft') return 'warn';
  if (s === 'rejected' || s === 'blacklisted') return 'danger';
  return 'secondary';
}

/** Label status Indonesia. */
function statusLabel(status) {
  const map = {
    draft: 'Draft',
    pending: 'Menunggu',
    active: 'Aktif',
    rejected: 'Ditolak',
    blacklisted: 'Blacklist',
    deactivated: 'Nonaktif',
  };
  return map[status] ?? status ?? '—';
}

/** Boleh daftar internal. */
const canList = computed(() => can('vendor_list'));
/** Boleh registrasi. */
const canInsert = computed(() => can('vendor_insert'));
/** Boleh update. */
const canUpdate = computed(() => can('vendor_update'));
/** Boleh verifikasi. */
const canVerify = computed(() => can('vendor_verify'));
/** Boleh blacklist. */
const canBlacklist = computed(() => can('vendor_blacklist'));
/** Boleh skor. */
const canSkor = computed(() => can('vendor_skor_submit'));
/** Boleh buat tiket. */
const canTiketCreate = computed(() => can('vendor_tiket_create'));
/** Boleh resolve tiket. */
const canTiketResolve = computed(() => can('vendor_tiket_resolve'));

/** Vendor aktif dari detail. */
const currentVendor = computed(() => detail.value?.vendor ?? null);

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan modul. */
async function loadSummary() {
  try {
    const res = await module(MODULE_ID, 'data', 'list', {});
    summary.value = res.result?.result ?? res.result ?? null;
  } catch {
    summary.value = null;
  }
}

/** Muat daftar vendor (internal) atau auto-detail own-data. */
async function loadList() {
  pageError.value = '';
  loading.value = true;
  try {
    await loadSummary();
    if (!canList.value) {
      const ownId = summary.value?.own_vendor_id;
      if (ownId) {
        await openDetail(ownId);
      } else {
        rows.value = [];
        total.value = 0;
        viewMode.value = 'list';
      }
      return;
    }
    const page = Math.floor(first.value / limit.value) + 1;
    const res = await module(MODULE_ID, 'vendor', 'list', {
      page,
      limit: limit.value,
      keyword: keyword.value.trim(),
      vendor_status: filterStatus.value || undefined,
    });
    rows.value = unwrapList(res.result);
    total.value = Number(res.total ?? res.result?.total ?? 0);
    viewMode.value = 'list';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
    rows.value = [];
    total.value = 0;
  } finally {
    loading.value = false;
  }
}

/** Buka detail vendor. */
async function openDetail(vendorId) {
  pageError.value = '';
  detailLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'get', { vendor_id: vendorId });
    const payload = res.result?.result ?? res.result;
    detail.value = payload;
    const v = payload?.vendor ?? {};
    const d = payload?.detail ?? {};
    editForm.vendor_nama = v.vendor_nama ?? '';
    editForm.vendor_npwp = v.vendor_npwp ?? '';
    editForm.vendor_alamat = v.vendor_alamat ?? '';
    editForm.vendor_nib = d?.vendor_nib ?? '';
    editForm.vendor_bidang_usaha = d?.vendor_bidang_usaha ?? '';
    editForm.vendor_rekening_bank = d?.vendor_rekening_bank ?? '';
    detailTab.value = 'profil';
    viewMode.value = 'detail';
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    detailLoading.value = false;
  }
}

/** Kembali ke list. */
function backToList() {
  detail.value = null;
  viewMode.value = 'list';
  loadList();
}

/** Cari / refresh list. */
function onSearch() {
  first.value = 0;
  loadList();
}

/** Paginator. */
function onPage(e) {
  onPaginatorPage(e);
  loadList();
}

/** Buka modal registrasi. */
function openInsert() {
  Object.assign(insertForm, {
    username: '',
    password: '',
    nama: '',
    email: '',
    vendor_nama: '',
    vendor_npwp: '',
    vendor_alamat: '',
    vendor_nib: '',
    vendor_bidang_usaha: '',
  });
  showInsert.value = true;
}

/** Simpan registrasi. */
async function submitInsert() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'insert', { ...insertForm });
    toast.success(res.message || 'Registrasi berhasil.');
    showInsert.value = false;
    // Staff (punya list): buka detail; own-data: refresh lewat loadList (buka own detail bila ada).
    const vendorId = res.result?.vendor_id ?? res.result?.result?.vendor_id;
    if (canList.value && vendorId) {
      await openDetail(vendorId);
    } else {
      await loadList();
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Simpan update profil. */
async function submitUpdate() {
  if (!currentVendor.value?.vendor_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'vendor', 'update', {
      vendor_id: currentVendor.value.vendor_id,
      ...editForm,
    });
    toast.success('Profil diperbarui.');
    await openDetail(currentVendor.value.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka modal verifikasi. */
function openVerify() {
  verifyForm.decision = 'approved';
  verifyForm.alasan = '';
  showVerify.value = true;
}

/** Submit verifikasi. */
async function submitVerify() {
  if (!currentVendor.value?.vendor_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'vendor', 'verify', {
      vendor_id: currentVendor.value.vendor_id,
      decision: verifyForm.decision,
      vendor_verifikasi_alasan: verifyForm.alasan,
    });
    toast.success('Keputusan verifikasi tersimpan.');
    showVerify.value = false;
    await openDetail(currentVendor.value.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka modal blacklist. */
function openBlacklist() {
  blacklistForm.alasan = '';
  blacklistForm.mulai = new Date().toISOString().slice(0, 10);
  blacklistForm.selesai = '';
  showBlacklist.value = true;
}

/** Submit blacklist. */
async function submitBlacklist() {
  if (!currentVendor.value?.vendor_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'vendor', 'blacklist', {
      vendor_id: currentVendor.value.vendor_id,
      vendor_blacklist_alasan: blacklistForm.alasan,
      vendor_blacklist_mulai: blacklistForm.mulai || undefined,
      vendor_blacklist_selesai: blacklistForm.selesai || undefined,
    });
    toast.success('Vendor di-blacklist.');
    showBlacklist.value = false;
    await openDetail(currentVendor.value.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka modal skor. */
function openSkor() {
  skorForm.predikat = 'Baik';
  skorForm.kualitas = 80;
  skorForm.ketepatan = 80;
  skorForm.pelayanan = 80;
  showSkor.value = true;
}

/** Submit skor. */
async function submitSkor() {
  if (!currentVendor.value?.vendor_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'vendor_skor', 'submit', {
      vendor_id: currentVendor.value.vendor_id,
      vendor_skor_predikat: skorForm.predikat,
      vendor_skor_indikator: {
        kualitas: skorForm.kualitas,
        ketepatan: skorForm.ketepatan,
        pelayanan: skorForm.pelayanan,
      },
    });
    toast.success('Penilaian tersimpan.');
    showSkor.value = false;
    await openDetail(currentVendor.value.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Buka modal tiket. */
function openTiket() {
  tiketForm.judul = '';
  tiketForm.deskripsi = '';
  showTiket.value = true;
}

/** Submit tiket baru. */
async function submitTiket() {
  if (!currentVendor.value?.vendor_id) return;
  saving.value = true;
  try {
    await module(MODULE_ID, 'vendor_tiket', 'create', {
      vendor_id: currentVendor.value.vendor_id,
      vendor_tiket_judul: tiketForm.judul,
      vendor_tiket_deskripsi: tiketForm.deskripsi,
    });
    toast.success('Tiket dibuat.');
    showTiket.value = false;
    await openDetail(currentVendor.value.vendor_id);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Kirim blast ke vendor aktif. */
async function sendBlast() {
  saving.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor_blast', 'send', {
      vendor_blast_judul: blastForm.judul,
      vendor_blast_pesan: blastForm.pesan,
    });
    toast.success(res?.message || 'Pemberitahuan terkirim.');
    showBlast.value = false;
    blastForm.judul = '';
    blastForm.pesan = '';
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

/** Resolve tiket. */
async function resolveTiket(row, status) {
  saving.value = true;
  try {
    await module(MODULE_ID, 'vendor_tiket', 'resolve', {
      vendor_tiket_id: row.vendor_tiket_id,
      vendor_tiket_status: status,
    });
    toast.success('Tiket diperbarui.');
    if (currentVendor.value?.vendor_id) {
      await openDetail(currentVendor.value.vendor_id);
    }
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    saving.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
  loadList();
});
</script>

<template>
  <div class="module-vendor">
    <AppPageAlert v-if="pageError" :message="pageError" class="mb-2" @retry="loadList" />

    <!-- LIST -->
    <div v-if="viewMode === 'list'" class="ev-shell">
      <div class="ev-shell-header">
        <div class="ev-shell-header-text">
          <h2 class="ev-title">Manajemen Vendor</h2>
          <p class="ev-subtitle">
            Registrasi, verifikasi, blacklist, kinerja, dan helpdesk penyedia
            <span v-if="summary?.total_vendor != null"> · {{ summary.total_vendor }} data</span>
          </p>
        </div>
        <div class="ev-shell-header-actions">
          <Button
            v-if="can('vendor_blast_send')"
            label="Blast"
            icon="pi pi-megaphone"
            severity="secondary"
            outlined
            size="small"
            @click="showBlast = true"
          />
          <Button
            v-if="canInsert"
            label="Registrasi"
            icon="pi pi-plus"
            size="small"
            @click="openInsert"
          />
          <Button
            label="Muat ulang"
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            :loading="loading"
            @click="loadList"
          />
        </div>
      </div>

      <div class="ev-shell-body">
        <div v-if="canList" class="ev-toolbar">
          <InputText
            v-model="keyword"
            placeholder="Cari nama / NPWP…"
            class="w-full md:w-20rem"
            @keyup.enter="onSearch"
          />
          <Select
            v-model="filterStatus"
            :options="statusOptions"
            option-label="label"
            option-value="value"
            placeholder="Status"
            show-clear
            class="w-12rem"
            @change="onSearch"
          />
          <Button label="Cari" icon="pi pi-search" size="small" @click="onSearch" />
        </div>

        <p v-if="!canList" class="ev-muted ev-panel m-0">
          Akun penyedia: gunakan Registrasi bila belum terhubung, atau detail profil akan dibuka
          otomatis setelah data tersedia.
        </p>

        <DataTable
          v-if="canList"
          :value="rows"
          :loading="loading"
          data-key="vendor_id"
          striped-rows
          size="small"
          class="ev-panel"
        >
          <Column field="vendor_nama" header="Nama penyedia" sortable />
          <Column field="vendor_npwp" header="NPWP" style="width: 9rem" />
          <Column header="Status" style="width: 8rem">
            <template #body="{ data }">
              <Tag :value="statusLabel(data.vendor_status)" :severity="statusSeverity(data.vendor_status)" />
            </template>
          </Column>
          <Column field="vendor_rating_rata" header="Rating" style="width: 5rem" />
          <Column header="" style="width: 5rem">
            <template #body="{ data }">
              <Button
                icon="pi pi-eye"
                text
                rounded
                size="small"
                aria-label="Detail"
                @click="openDetail(data.vendor_id)"
              />
            </template>
          </Column>
          <template #empty>
            <p class="ev-muted p-3 m-0">Belum ada data penyedia.</p>
          </template>
        </DataTable>
      </div>

      <div v-if="canList" class="ev-shell-footer">
        <AppPaginatorBar
          :first="first"
          :rows="limit"
          :total-records="total"
          :rows-per-page-options="rowsPerPageOptions"
          @page="onPage"
        />
      </div>
    </div>

    <!-- DETAIL -->
    <div v-else-if="viewMode === 'detail' && currentVendor" class="ev-shell">
      <div class="ev-shell-header">
        <div class="ev-shell-header-text">
          <h2 class="ev-title">{{ currentVendor.vendor_nama }}</h2>
          <p class="ev-subtitle">
            <Tag
              :value="statusLabel(currentVendor.vendor_status)"
              :severity="statusSeverity(currentVendor.vendor_status)"
              class="mr-2"
            />
            <span v-if="currentVendor.vendor_npwp">NPWP {{ currentVendor.vendor_npwp }}</span>
          </p>
        </div>
        <div class="ev-shell-header-actions">
          <Button
            v-if="canList"
            label="Kembali"
            icon="pi pi-arrow-left"
            severity="secondary"
            outlined
            size="small"
            @click="backToList"
          />
          <Button
            v-if="canVerify"
            label="Verifikasi"
            icon="pi pi-check"
            size="small"
            :loading="detailLoading"
            @click="openVerify"
          />
          <Button
            v-if="canBlacklist"
            label="Blacklist"
            icon="pi pi-ban"
            severity="danger"
            outlined
            size="small"
            @click="openBlacklist"
          />
          <Button
            v-if="canSkor"
            label="Nilai kinerja"
            icon="pi pi-star"
            severity="secondary"
            outlined
            size="small"
            @click="openSkor"
          />
          <Button
            v-if="canTiketCreate"
            label="Tiket"
            icon="pi pi-ticket"
            severity="secondary"
            outlined
            size="small"
            @click="openTiket"
          />
        </div>
      </div>

      <div class="ev-shell-body">
        <Tabs v-model:value="detailTab">
          <TabList>
            <Tab value="profil">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-building" aria-hidden="true" /> Profil
              </span>
            </Tab>
            <Tab value="dokumen">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-file" aria-hidden="true" /> Dokumen
              </span>
            </Tab>
            <Tab value="verifikasi">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-verified" aria-hidden="true" /> Verifikasi
              </span>
            </Tab>
            <Tab value="blacklist">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-ban" aria-hidden="true" /> Blacklist
              </span>
            </Tab>
            <Tab value="kinerja">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-chart-bar" aria-hidden="true" /> Kinerja
              </span>
            </Tab>
            <Tab value="helpdesk">
              <span class="inline-flex align-items-center gap-2">
                <i class="pi pi-comments" aria-hidden="true" /> Helpdesk
              </span>
            </Tab>
          </TabList>
          <TabPanels>
            <TabPanel value="profil">
              <div class="ev-panel">
                <div v-if="canUpdate" class="ev-form-grid mb-3">
                  <div class="ev-field">
                    <label for="ev-nama">Nama penyedia</label>
                    <InputText id="ev-nama" v-model="editForm.vendor_nama" fluid />
                  </div>
                  <div class="ev-field">
                    <label for="ev-npwp">NPWP</label>
                    <InputText id="ev-npwp" v-model="editForm.vendor_npwp" fluid />
                  </div>
                  <div class="ev-field ev-field-full">
                    <label for="ev-alamat">Alamat</label>
                    <Textarea id="ev-alamat" v-model="editForm.vendor_alamat" rows="2" fluid />
                  </div>
                  <div class="ev-field">
                    <label for="ev-nib">NIB</label>
                    <InputText id="ev-nib" v-model="editForm.vendor_nib" fluid />
                  </div>
                  <div class="ev-field">
                    <label for="ev-bidang">Bidang usaha</label>
                    <InputText id="ev-bidang" v-model="editForm.vendor_bidang_usaha" fluid />
                  </div>
                  <div class="ev-field">
                    <label for="ev-rek">Rekening bank</label>
                    <InputText id="ev-rek" v-model="editForm.vendor_rekening_bank" fluid />
                  </div>
                  <div class="ev-field-full">
                    <Button
                      label="Simpan profil"
                      icon="pi pi-save"
                      size="small"
                      :loading="saving"
                      @click="submitUpdate"
                    />
                  </div>
                </div>
                <dl v-else class="ev-dl">
                  <dt>Nama</dt>
                  <dd>{{ currentVendor.vendor_nama }}</dd>
                  <dt>NPWP</dt>
                  <dd>{{ currentVendor.vendor_npwp || '—' }}</dd>
                  <dt>Alamat</dt>
                  <dd>{{ currentVendor.vendor_alamat || '—' }}</dd>
                  <dt>Rating</dt>
                  <dd>{{ currentVendor.vendor_rating_rata ?? '—' }}</dd>
                </dl>
              </div>
            </TabPanel>

            <TabPanel value="dokumen">
              <div class="ev-panel">
                <DataTable :value="detail?.dokumen ?? []" size="small" data-key="vendor_dokumen_id">
                  <Column field="vendor_dokumen_jenis" header="Jenis" />
                  <Column field="vendor_dokumen_url" header="URL" />
                  <Column field="vendor_dokumen_berlaku_sampai" header="Berlaku sampai" />
                  <template #empty>
                    <p class="ev-muted m-0">Belum ada dokumen.</p>
                  </template>
                </DataTable>
              </div>
            </TabPanel>

            <TabPanel value="verifikasi">
              <div class="ev-panel">
                <div v-if="canVerify" class="ev-tab-actions">
                  <Button label="Keputusan baru" icon="pi pi-check" size="small" @click="openVerify" />
                </div>
                <DataTable :value="detail?.verifikasi ?? []" size="small" data-key="vendor_verifikasi_id">
                  <Column field="vendor_verifikasi_model" header="Model" />
                  <Column field="vendor_verifikasi_status" header="Status" />
                  <Column field="vendor_verifikasi_alasan" header="Alasan" />
                  <Column header="Waktu">
                    <template #body="{ data }">
                      {{ formatDate?.(data.created_at) ?? data.created_at }}
                    </template>
                  </Column>
                  <template #empty>
                    <p class="ev-muted m-0">Belum ada jejak verifikasi.</p>
                  </template>
                </DataTable>
              </div>
            </TabPanel>

            <TabPanel value="blacklist">
              <div class="ev-panel">
                <DataTable :value="detail?.blacklist ?? []" size="small" data-key="vendor_blacklist_id">
                  <Column field="vendor_blacklist_alasan" header="Alasan" />
                  <Column field="vendor_blacklist_mulai" header="Mulai" />
                  <Column field="vendor_blacklist_selesai" header="Selesai" />
                  <Column field="vendor_blacklist_status" header="Status" />
                  <template #empty>
                    <p class="ev-muted m-0">Tidak ada riwayat blacklist.</p>
                  </template>
                </DataTable>
              </div>
            </TabPanel>

            <TabPanel value="kinerja">
              <div class="ev-panel">
                <div v-if="canSkor" class="ev-tab-actions">
                  <Button label="Tambah penilaian" icon="pi pi-star" size="small" @click="openSkor" />
                </div>
                <DataTable :value="detail?.skor ?? []" size="small" data-key="vendor_skor_id">
                  <Column field="vendor_skor_predikat" header="Predikat" />
                  <Column header="Indikator">
                    <template #body="{ data }">
                      <code class="text-xs">{{
                        typeof data.vendor_skor_indikator === 'string'
                          ? data.vendor_skor_indikator
                          : JSON.stringify(data.vendor_skor_indikator)
                      }}</code>
                    </template>
                  </Column>
                  <Column header="Waktu">
                    <template #body="{ data }">
                      {{ formatDate?.(data.created_at) ?? data.created_at }}
                    </template>
                  </Column>
                  <template #empty>
                    <p class="ev-muted m-0">Belum ada penilaian.</p>
                  </template>
                </DataTable>
              </div>
            </TabPanel>

            <TabPanel value="helpdesk">
              <div class="ev-panel">
                <div v-if="canTiketCreate" class="ev-tab-actions">
                  <Button label="Buat tiket" icon="pi pi-plus" size="small" @click="openTiket" />
                </div>
                <DataTable :value="detail?.tiket ?? []" size="small" data-key="vendor_tiket_id">
                  <Column field="vendor_tiket_judul" header="Judul" />
                  <Column field="vendor_tiket_status" header="Status" style="width: 7rem" />
                  <Column field="vendor_tiket_deskripsi" header="Deskripsi" />
                  <Column v-if="canTiketResolve" header="" style="width: 10rem">
                    <template #body="{ data }">
                      <Button
                        v-if="data.vendor_tiket_status === 'open'"
                        label="Proses"
                        size="small"
                        text
                        @click="resolveTiket(data, 'in_progress')"
                      />
                      <Button
                        v-if="data.vendor_tiket_status !== 'resolved' && data.vendor_tiket_status !== 'closed'"
                        label="Selesai"
                        size="small"
                        text
                        @click="resolveTiket(data, 'resolved')"
                      />
                    </template>
                  </Column>
                  <template #empty>
                    <p class="ev-muted m-0">Belum ada tiket.</p>
                  </template>
                </DataTable>
              </div>
            </TabPanel>
          </TabPanels>
        </Tabs>
      </div>
    </div>

    <!-- Modal registrasi -->
    <AppModalDialog
      v-model:visible="showInsert"
      variant="primary"
      icon="pi pi-plus"
      title="Registrasi penyedia"
      subtitle="Buat akun login + data badan usaha"
      size="form"
      maximizable
    >
      <div class="ev-form-grid">
        <div class="ev-field">
          <label for="ins-user">Nama pengguna</label>
          <InputText id="ins-user" v-model="insertForm.username" autocomplete="off" fluid />
        </div>
        <div class="ev-field">
          <label for="ins-pass">Kata sandi</label>
          <Password id="ins-pass" v-model="insertForm.password" :feedback="false" toggle-mask fluid />
        </div>
        <div class="ev-field">
          <label for="ins-nama">Nama PIC</label>
          <InputText id="ins-nama" v-model="insertForm.nama" fluid />
        </div>
        <div class="ev-field">
          <label for="ins-email">Email</label>
          <InputText id="ins-email" v-model="insertForm.email" fluid />
        </div>
        <div class="ev-field ev-field-full">
          <label for="ins-vnama">Nama penyedia</label>
          <InputText id="ins-vnama" v-model="insertForm.vendor_nama" fluid />
        </div>
        <div class="ev-field">
          <label for="ins-npwp">NPWP</label>
          <InputText id="ins-npwp" v-model="insertForm.vendor_npwp" fluid />
        </div>
        <div class="ev-field">
          <label for="ins-nib">NIB</label>
          <InputText id="ins-nib" v-model="insertForm.vendor_nib" fluid />
        </div>
        <div class="ev-field ev-field-full">
          <label for="ins-alamat">Alamat</label>
          <Textarea id="ins-alamat" v-model="insertForm.vendor_alamat" rows="2" fluid />
        </div>
        <div class="ev-field ev-field-full">
          <label for="ins-bidang">Bidang usaha</label>
          <InputText id="ins-bidang" v-model="insertForm.vendor_bidang_usaha" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showInsert = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="submitInsert" />
      </template>
    </AppModalDialog>

    <!-- Modal verifikasi -->
    <AppModalDialog
      v-model:visible="showVerify"
      variant="success"
      icon="pi pi-verified"
      title="Verifikasi penyedia"
      subtitle="Model DRT sederhana"
      size="md"
    >
      <div class="ev-form-grid">
        <div class="ev-field ev-field-full">
          <label>Keputusan</label>
          <Select
            v-model="verifyForm.decision"
            :options="decisionOptions"
            option-label="label"
            option-value="value"
            fluid
          />
        </div>
        <div class="ev-field ev-field-full">
          <label for="ver-alasan">Alasan (wajib jika ditolak)</label>
          <Textarea id="ver-alasan" v-model="verifyForm.alasan" rows="3" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showVerify = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="submitVerify" />
      </template>
    </AppModalDialog>

    <!-- Modal blacklist -->
    <AppModalDialog
      v-model:visible="showBlacklist"
      variant="danger"
      icon="pi pi-ban"
      title="Blacklist penyedia"
      subtitle="Mode langsung (MVP)"
      size="md"
    >
      <div class="ev-form-grid">
        <div class="ev-field ev-field-full">
          <label for="bl-alasan">Alasan</label>
          <Textarea id="bl-alasan" v-model="blacklistForm.alasan" rows="3" fluid />
        </div>
        <div class="ev-field">
          <label for="bl-mulai">Mulai</label>
          <InputText id="bl-mulai" v-model="blacklistForm.mulai" placeholder="YYYY-MM-DD" fluid />
        </div>
        <div class="ev-field">
          <label for="bl-selesai">Selesai (opsional)</label>
          <InputText id="bl-selesai" v-model="blacklistForm.selesai" placeholder="YYYY-MM-DD" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBlacklist = false" />
        <Button label="Blacklist" severity="danger" icon="pi pi-ban" :loading="saving" @click="submitBlacklist" />
      </template>
    </AppModalDialog>

    <!-- Modal skor -->
    <AppModalDialog
      v-model:visible="showSkor"
      variant="primary"
      icon="pi pi-star"
      title="Penilaian kinerja"
      size="md"
    >
      <div class="ev-form-grid">
        <div class="ev-field ev-field-full">
          <label for="sk-pred">Predikat</label>
          <InputText id="sk-pred" v-model="skorForm.predikat" fluid />
        </div>
        <div class="ev-field">
          <label for="sk-k">Kualitas (0–100)</label>
          <InputText id="sk-k" v-model.number="skorForm.kualitas" type="number" fluid />
        </div>
        <div class="ev-field">
          <label for="sk-t">Ketepatan</label>
          <InputText id="sk-t" v-model.number="skorForm.ketepatan" type="number" fluid />
        </div>
        <div class="ev-field">
          <label for="sk-p">Pelayanan</label>
          <InputText id="sk-p" v-model.number="skorForm.pelayanan" type="number" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showSkor = false" />
        <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="submitSkor" />
      </template>
    </AppModalDialog>

    <!-- Modal tiket -->
    <AppModalDialog
      v-model:visible="showTiket"
      variant="info"
      icon="pi pi-ticket"
      title="Tiket helpdesk"
      size="md"
    >
      <div class="ev-form-grid">
        <div class="ev-field ev-field-full">
          <label for="tk-judul">Judul</label>
          <InputText id="tk-judul" v-model="tiketForm.judul" fluid />
        </div>
        <div class="ev-field ev-field-full">
          <label for="tk-desk">Deskripsi</label>
          <Textarea id="tk-desk" v-model="tiketForm.deskripsi" rows="4" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showTiket = false" />
        <Button label="Kirim" icon="pi pi-send" :loading="saving" @click="submitTiket" />
      </template>
    </AppModalDialog>

    <AppModalDialog
      v-model:visible="showBlast"
      variant="info"
      icon="pi pi-megaphone"
      title="Blast vendor"
      subtitle="Kirim pemberitahuan ke PIC vendor aktif"
      size="md"
    >
      <div class="ev-form-grid">
        <div class="ev-field ev-field-full">
          <label for="bl-judul">Judul</label>
          <InputText id="bl-judul" v-model="blastForm.judul" fluid />
        </div>
        <div class="ev-field ev-field-full">
          <label for="bl-pesan">Pesan</label>
          <Textarea id="bl-pesan" v-model="blastForm.pesan" rows="4" fluid />
        </div>
      </div>
      <template #footer>
        <Button label="Batal" severity="secondary" outlined @click="showBlast = false" />
        <Button label="Kirim" icon="pi pi-send" :loading="saving" @click="sendBlast" />
      </template>
    </AppModalDialog>
  </div>
</template>
