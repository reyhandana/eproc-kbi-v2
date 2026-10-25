<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Column from 'primevue/column';
import DataTable from 'primevue/datatable';
import Menu from 'primevue/menu';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useProcReqEdit } from '@/composables/useProcReqEdit';
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useModulesStore } from '@/stores/modules';
import ActivityTimeline from './components/ActivityTimeline.vue';
import ApprovalFlowStepper from './components/ApprovalFlowStepper.vue';
import RefStatusTag from './components/RefStatusTag.vue';
import { canDeleteStatus, canEditStatus, canSubmitStatus } from './components/requestStatus.js';
import './request-view.css';

// ============================================================
// PROPS
// ============================================================
/** Payload dari openModule — sumber PK multi-instance. */
const props = defineProps({
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'request-view';
/** Modul daftar tujuan tombol kembali (tab Purchase Request). */
const LIST_MODULE_ID = 'request';

// Dispatcher API + RBAC view/edit + toast + konfirmasi + formatter + store tab
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('request-edit');
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const { openRequestEdit } = useRequestEdit(MODULE_ID);
const { openProcReqCreate } = useProcReqEdit(MODULE_ID);
const { can: canProcReq } = useRbac('procurement-request-edit');
const modulesStore = useModulesStore();

// ============================================================
// STATE
// ============================================================
/** PK request dari payload tab. */
const requestId = computed(() => String(props.payload?.request_id ?? '').trim() || null);
/** Sedang memuat bundel detail. */
const loading = ref(false);
/** Sedang menjalankan aksi (ajukan / hapus). */
const busy = ref(false);
/** Error muat detail. */
const pageError = ref('');
/** Bundel request_get (termasuk approval + aktivitas). */
const detail = ref(null);
/** Ringkasan flag tenant (form mandiri aktif). */
const summary = ref(null);
/** Menu popup Proses Lanjutan. */
const menuRef = ref(null);

// ============================================================
// COMPUTED
// ============================================================
/** Status request saat ini. */
const status = computed(() => String(detail.value?.request_status ?? ''));
/** Dibuka dari monitoring pengadaan — kembali ke daftar itu. */
const backToMonitoring = computed(() => String(props.payload?.from_module_id ?? '').trim() === 'request-monitoring');
/** Form mandiri aktif. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Tombol Ubah hanya untuk draft/revisi, dan tidak dari pantauan baca-saja. */
const showEdit = computed(
  () => !backToMonitoring.value && standaloneActive.value && canEdit('request_update') && canEditStatus(status.value),
);
/** Tampilkan "tidak ditemukan" bila tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !requestId.value);
/** Boleh buat Procurement Request setelah disetujui + hak form ProcReq. */
const canBuatProcReq = computed(
  () => !backToMonitoring.value && status.value === 'disetujui' && canProcReq('proc_req_insert'),
);

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
  if (backToMonitoring.value) return [];
  const items = [];
  if (can('request_submit') && standaloneActive.value && canSubmitStatus(status.value)) {
    items.push({
      label: status.value === 'dikembalikan' ? 'Ajukan ulang' : 'Ajukan persetujuan',
      icon: 'pi pi-send',
      command: () => void submitRequest(),
    });
  }
  if (can('request_delete') && canDeleteStatus(status.value)) {
    if (items.length) items.push({ separator: true });
    items.push({ label: 'Hapus', icon: 'pi pi-trash', class: 'pl-menu-danger', command: () => void deleteRequest() });
  }
  return items;
});

/** Field pelaksanaan/anggaran tambahan (request_detail + fallback header). */
const reqExtra = computed(() => {
  const r = detail.value;
  if (!r) return {};
  const d = r.detail && typeof r.detail === 'object' ? r.detail : {};
  return {
    ...d,
    request_lokasi: d.request_lokasi ?? r.request_lokasi,
    request_justifikasi: d.request_justifikasi ?? r.request_justifikasi,
  };
});

/** Baris daftar kebutuhan datar (gabungan semua lingkup). */
const kebutuhanItems = computed(() => {
  const rows = [];
  for (const L of detail.value?.lingkup || []) {
    for (const it of L.items || []) {
      rows.push(it);
    }
  }
  return rows;
});

/** Total estimasi dari rincian kebutuhan. */
const totalEstimasi = computed(() =>
  kebutuhanItems.value.reduce((sum, it) => sum + Number(it.request_lingkup_item_subtotal || 0), 0),
);

/** Daftar calon vendor usulan. */
const calonVendors = computed(() => detail.value?.vendors || []);
/** Apakah unit punya calon vendor. */
const punyaCalonVendor = computed(() => {
  const flag = detail.value?.request_punya_calon_vendor;
  if (flag === true || flag === 1 || flag === '1' || flag === 't') return true;
  if (flag === false || flag === 0 || flag === '0' || flag === 'f') return false;
  return calonVendors.value.length > 0;
});

/** Label metode usulan. */
const metodeLabel = computed(() => {
  const m = detail.value?.metode;
  return m?.metode_nama || detail.value?.metode_nama || null;
});

/** Prioritas mentah (normalisasi lowercase). */
const prioritasKey = computed(() => String(detail.value?.request_prioritas ?? '').trim().toLowerCase());
/** Label prioritas tampilan. */
const prioritasLabel = computed(() => {
  const map = { tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah' };
  const raw = String(detail.value?.request_prioritas ?? '').trim();
  return map[prioritasKey.value] || raw || '—';
});

/** Riwayat perjalanan PR → paket sampai tahap saat ini. */
const aktivitas = computed(() => detail.value?.aktivitas ?? []);
/** Ada peringatan revisi/penolakan + catatan approver terakhir. */
const catatanApprover = computed(() => {
  if (status.value !== 'dikembalikan' && status.value !== 'ditolak') return '';
  const steps = detail.value?.approval?.steps ?? [];
  const last = [...steps].reverse().find((s) => s.catatan && (s.status === 'dikembalikan' || s.status === 'ditolak'));
  return last ? `${last.approver_nama || 'Approver'}: ${last.catatan}` : '';
});

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Teks kosong → em dash. */
function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Tanggal pendek (mockup: 21 Okt 2026). */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

/** Badge status calon vendor: urutan pertama = direkomendasikan. */
function vendorBadge(index) {
  return index === 0
    ? { label: 'Direkomendasikan', severity: 'success' }
    : { label: 'Alternatif', severity: 'info' };
}

/** Kelas ikon berkas menurut nama/jenis. */
function fileIconClass(doc) {
  const name = `${doc?.request_dokumen_nama || ''} ${doc?.request_dokumen_jenis || ''} ${doc?.request_dokumen_url || ''}`.toLowerCase();
  if (name.includes('pdf')) return 'rv-file-icon--pdf';
  if (name.includes('doc') || name.includes('word')) return 'rv-file-icon--doc';
  if (name.includes('xls') || name.includes('sheet')) return 'rv-file-icon--xls';
  if (name.includes('png') || name.includes('jpg') || name.includes('jpeg') || name.includes('image')) return 'rv-file-icon--img';
  return 'rv-file-icon--other';
}

/** Ikon PrimeIcons untuk jenis berkas. */
function filePiIcon(doc) {
  const name = `${doc?.request_dokumen_nama || ''} ${doc?.request_dokumen_jenis || ''}`.toLowerCase();
  if (name.includes('pdf')) return 'pi pi-file-pdf';
  if (name.includes('doc')) return 'pi pi-file-word';
  if (name.includes('xls')) return 'pi pi-file-excel';
  if (name.includes('png') || name.includes('jpg') || name.includes('jpeg')) return 'pi pi-image';
  return 'pi pi-file';
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Tutup tab detail lalu aktifkan daftar asal (monitoring) atau daftar Purchase Request. */
async function goBack() {
  const tabId = modulesStore.activeTab;
  const target = backToMonitoring.value ? 'request-monitoring' : LIST_MODULE_ID;
  if (tabId) modulesStore.closeTab(tabId);
  await modulesStore.openModule(target);
}

/** Cetak halaman detail. */
function printDetail() {
  window.print();
}

/** Buka form buat Procurement Request (setelah PR disetujui). */
function buatProcReq() {
  if (!canBuatProcReq.value) return;
  openProcReqCreate({
    pola: 'pr_langsung',
    title: `ProcReq dari ${detail.value?.request_nomor || 'PR'}`,
  });
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat detail + meta flag. */
async function loadProfile() {
  if (!requestId.value) {
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const meta = await module(MODULE_ID, 'data', 'list', {});
    summary.value = meta?.result ?? meta;
    const res = await module(MODULE_ID, 'request', 'get', { request_id: requestId.value });
    detail.value = res?.result ?? res;
  } catch (e) {
    detail.value = null;
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Ajukan request untuk persetujuan setelah konfirmasi. */
async function submitRequest() {
  if (!detail.value) return;
  const ok = await confirm(
    'Ajukan untuk persetujuan?',
    `Request "${detail.value.request_judul}" akan dikirim ke approver dan tidak dapat diubah sampai ada keputusan.`,
    'Ya, ajukan',
  );
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'request', 'submit', { request_id: detail.value.request_id });
    toast.success(res.message || 'Request diajukan.');
    window.dispatchEvent(new CustomEvent('fw:request-saved', { detail: { request_id: detail.value.request_id } }));
    await loadProfile();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Hapus request setelah konfirmasi, lalu tutup tab detail. */
async function deleteRequest() {
  if (!detail.value) return;
  const ok = await confirmDelete('Hapus request?', `Request "${detail.value.request_judul}" akan dihapus.`);
  if (!ok) return;
  busy.value = true;
  try {
    const res = await module(MODULE_ID, 'request', 'delete', { request_id: detail.value.request_id });
    toast.success(res.message || 'Request dihapus.');
    window.dispatchEvent(new CustomEvent('fw:request-saved', { detail: { request_id: detail.value.request_id } }));
    goBack();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Muat ulang bila form/daftar menyimpan request yang sama. */
function onRequestSaved(ev) {
  const id = String(ev?.detail?.request_id ?? '');
  if (id && id === requestId.value) void loadProfile();
}

// ============================================================
// LIFECYCLE
// ============================================================
watch(requestId, () => void loadProfile());

onMounted(() => {
  void loadProfile();
  window.addEventListener('fw:request-saved', onRequestSaved);
});

onUnmounted(() => window.removeEventListener('fw:request-saved', onRequestSaved));
</script>

<template>
  <div class="module-request-view">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading && !detail" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <div v-if="showNotFound" class="rv-notfound">
        <i class="pi pi-file-edit" aria-hidden="true"></i>
        <p>
          Belum ada request yang dipilih. Buka dari
          <a href="#" class="rv-notfound-link" @click.prevent="goBack">daftar Purchase Request</a>.
        </p>
      </div>

      <template v-else-if="detail">
        <!-- ── Page header ── -->
        <header class="rv-page-head">
          <div class="rv-page-head-text">
            <h1 class="rv-page-title">Detail Purchase Request</h1>
          </div>
          <div class="rv-page-actions">
            <Button
              :label="backToMonitoring ? 'Kembali' : 'Purchase Request'"
              icon="pi pi-arrow-left"
              severity="secondary"
              outlined
              size="small"
              :aria-label="backToMonitoring ? 'Kembali ke monitoring Purchase Request' : 'Kembali ke daftar Purchase Request'"
              @click="goBack"
            />
            <Button label="Cetak" icon="pi pi-print" size="small" class="rv-btn-primary" @click="printDetail" />
            <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="openRequestEdit(detail)" />
            <Button
              v-if="menuItems.length"
              label="Proses Lanjutan"
              icon="pi pi-angle-down"
              icon-pos="right"
              size="small"
              severity="secondary"
              outlined
              :loading="busy"
              aria-haspopup="true"
              @click="toggleMenu"
            />
            <Menu ref="menuRef" :model="menuItems" popup />
          </div>
        </header>

        <!-- ── Meta strip (2 baris × 4 kolom) ── -->
        <section class="pl-d-card rv-meta">
          <div class="rv-meta-grid">
            <div class="rv-meta-item">
              <span class="rv-meta-icon rv-meta-icon--blue" aria-hidden="true"><i class="pi pi-hashtag" /></span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Nomor PR</span>
                <strong class="rv-meta-value" :title="dash(detail.request_nomor)">{{ dash(detail.request_nomor) }}</strong>
              </div>
            </div>
            <div class="rv-meta-item">
              <span class="rv-meta-icon rv-meta-icon--amber" aria-hidden="true"><i class="pi pi-info-circle" /></span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Status</span>
                <RefStatusTag :status="status" />
              </div>
            </div>
            <div class="rv-meta-item">
              <span class="rv-meta-icon rv-meta-icon--blue" aria-hidden="true"><i class="pi pi-calendar" /></span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Tanggal Request</span>
                <strong class="rv-meta-value">{{ tgl(detail.request_tanggal) }}</strong>
              </div>
            </div>
            <div class="rv-meta-item">
              <span class="rv-meta-icon rv-meta-icon--purple" aria-hidden="true"><i class="pi pi-building" /></span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Unit</span>
                <strong class="rv-meta-value" :title="dash(detail.unit_nama || detail.unit_id)">{{ dash(detail.unit_nama || detail.unit_id) }}</strong>
              </div>
            </div>
            <div class="rv-meta-item">
              <span class="rv-meta-icon rv-meta-icon--teal" aria-hidden="true"><i class="pi pi-user" /></span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Diminta Oleh</span>
                <strong class="rv-meta-value" :title="dash(detail.pemohon_nama)">{{ dash(detail.pemohon_nama) }}</strong>
              </div>
            </div>
            <div class="rv-meta-item">
              <span class="rv-meta-icon" :class="prioritasKey === 'tinggi' ? 'rv-meta-icon--red' : 'rv-meta-icon--slate'" aria-hidden="true">
                <i :class="prioritasKey === 'tinggi' ? 'pi pi-arrow-up' : 'pi pi-flag'" />
              </span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Prioritas</span>
                <strong class="rv-meta-value" :class="{ 'rv-prio--tinggi': prioritasKey === 'tinggi' }">{{ prioritasLabel }}</strong>
              </div>
            </div>
            <div class="rv-meta-item">
              <span class="rv-meta-icon rv-meta-icon--green" aria-hidden="true"><i class="pi pi-clock" /></span>
              <div class="rv-meta-text">
                <span class="rv-meta-label">Tanggal Dibutuhkan</span>
                <strong class="rv-meta-value">{{ tgl(detail.request_tanggal_dibutuhkan) }}</strong>
              </div>
            </div>
          </div>
          <p v-if="status === 'pending'" class="rv-meta-hint">
            <span class="rv-meta-lamp rv-meta-lamp--amber" aria-hidden="true" />
            Request sedang menunggu persetujuan dan tidak dapat diubah sampai ada keputusan.
          </p>
        </section>

        <Message v-if="catatanApprover" severity="warn" :closable="false">
          {{ status === 'ditolak' ? 'Request ditolak.' : 'Request dikembalikan untuk revisi.' }} {{ catatanApprover }}
        </Message>

        <!-- ── Informasi Permintaan ── -->
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-info-circle" aria-hidden="true"></i>Informasi Permintaan</h2>
          <div class="rv-info-grid">
            <div class="rv-info-col">
              <div class="rv-info-row">
                <span class="rv-info-label">Unit Pemohon</span>
                <span class="rv-info-value">{{ dash(detail.unit_nama || detail.unit_id) }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Pemohon</span>
                <span class="rv-info-value">{{ dash(detail.pemohon_nama) }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Kategori</span>
                <span class="rv-info-value">{{ dash(detail.request_kategori || detail.jenis_pengadaan?.jenis_pengadaan_nama) }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Tujuan Pengadaan</span>
                <span class="rv-info-value">{{ detail.request_deskripsi || detail.request_judul || '—' }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Sumber Anggaran</span>
                <span class="rv-info-value">{{ dash(detail.request_sumber_anggaran) }}</span>
              </div>
            </div>
            <div class="rv-info-col">
              <div class="rv-info-row">
                <span class="rv-info-label">Justifikasi</span>
                <span class="rv-info-value">{{ reqExtra.request_justifikasi || '—' }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Lokasi Penggunaan</span>
                <span class="rv-info-value">{{ dash(reqExtra.request_lokasi) }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Metode Pengadaan</span>
                <span class="rv-info-value">{{ dash(metodeLabel) }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Calon Vendor</span>
                <span class="rv-info-value">{{ punyaCalonVendor ? 'Ya' : 'Tidak' }}</span>
              </div>
              <div class="rv-info-row">
                <span class="rv-info-label">Pagu Anggaran</span>
                <span class="rv-info-value rv-info-value--money">{{ money(detail.request_pagu) }}</span>
              </div>
            </div>
          </div>
        </section>

        <!-- ── Daftar Kebutuhan ── -->
        <section class="pl-d-card">
          <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Daftar Kebutuhan</h2>
          <div class="pl-table-scroll">
            <DataTable :value="kebutuhanItems" data-key="request_lingkup_item_id" size="small" class="rv-table">
              <template #empty>
                <div class="rv-empty">
                  <i class="pi pi-inbox" aria-hidden="true"></i>
                  <p>Belum ada daftar kebutuhan.</p>
                </div>
              </template>
              <Column header="No" style="width: 3rem">
                <template #body="{ index }">{{ index + 1 }}</template>
              </Column>
              <Column header="Nama Barang / Jasa" style="min-width: 12rem">
                <template #body="{ data }">
                  <strong>{{ dash(data.request_lingkup_item_nama) }}</strong>
                </template>
              </Column>
              <Column header="Spesifikasi" style="min-width: 14rem">
                <template #body="{ data }">
                  <span class="rv-spec">{{ data.request_lingkup_item_spesifikasi || '—' }}</span>
                </template>
              </Column>
              <Column header="Qty" style="width: 4.5rem">
                <template #body="{ data }">
                  <span class="pl-d-qty">{{ data.request_lingkup_item_qty ?? '—' }}</span>
                </template>
              </Column>
              <Column field="request_lingkup_item_satuan" header="Satuan" style="width: 5.5rem" />
              <Column header="Estimasi Harga" style="width: 9.5rem">
                <template #body="{ data }">{{ money(data.request_lingkup_item_harga_satuan) }}</template>
              </Column>
              <Column header="Subtotal" style="width: 9.5rem">
                <template #body="{ data }">
                  <strong>{{ money(data.request_lingkup_item_subtotal) }}</strong>
                </template>
              </Column>
            </DataTable>
          </div>
          <div v-if="kebutuhanItems.length" class="rv-total-bar">
            <span class="rv-total-label">Total Estimasi</span>
            <strong class="rv-total-value">{{ money(totalEstimasi) }}</strong>
          </div>
        </section>

        <!-- ── Preferensi Pengadaan ── -->
        <section class="pl-d-card">
          <div class="rv-preferensi-head">
            <h2 class="pl-d-card-title m-0"><i class="pi pi-building" aria-hidden="true"></i>Preferensi Pengadaan</h2>
            <span class="rv-preferensi-badge">Opsional</span>
          </div>
          <p class="rv-preferensi-sub">
            Usulan metode: <strong>{{ dash(metodeLabel) }}</strong>
            <template v-if="!punyaCalonVendor"> · Unit tidak mengusulkan calon vendor.</template>
          </p>
          <div v-if="punyaCalonVendor" class="pl-table-scroll">
            <DataTable :value="calonVendors" data-key="request_vendor_id" size="small" class="rv-table">
              <template #empty>
                <div class="rv-empty">
                  <i class="pi pi-users" aria-hidden="true"></i>
                  <p>Belum ada calon vendor yang diusulkan.</p>
                </div>
              </template>
              <Column header="No" style="width: 3rem">
                <template #body="{ index }">{{ index + 1 }}</template>
              </Column>
              <Column header="Vendor" style="min-width: 11rem">
                <template #body="{ data }">
                  <strong>{{ dash(data.request_vendor_nama || data.master_vendor_nama) }}</strong>
                </template>
              </Column>
              <Column header="Status" style="width: 10rem">
                <template #body="{ index }">
                  <Tag
                    :value="vendorBadge(index).label"
                    :severity="vendorBadge(index).severity"
                    rounded
                    class="rv-vendor-tag"
                  />
                </template>
              </Column>
              <Column header="Estimasi Penawaran" style="width: 10rem">
                <template #body="{ data }">{{ money(data.request_vendor_estimasi_harga) }}</template>
              </Column>
              <Column header="Alasan Rekomendasi" style="min-width: 14rem">
                <template #body="{ data }">{{ data.request_vendor_alasan || '—' }}</template>
              </Column>
              <Column header="Lampiran" style="width: 11rem">
                <template #body="{ data }">
                  <a
                    v-if="data.request_vendor_quotation_url"
                    :href="data.request_vendor_quotation_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="rv-quot-link"
                  >
                    <i class="pi pi-paperclip" aria-hidden="true"></i>
                    {{ data.request_vendor_quotation_nama || 'Quotation' }}
                  </a>
                  <span v-else class="pl-sub">—</span>
                </template>
              </Column>
            </DataTable>
          </div>
        </section>

        <!-- ── Bawah: Lampiran | Alur + Aktivitas ── -->
        <div class="rv-bottom-grid">
          <div class="rv-bottom-col">
            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Lampiran</h2>
              <ul v-if="(detail.dokumen || []).length" class="rv-files">
                <li v-for="doc in detail.dokumen" :key="doc.request_dokumen_id" class="rv-file">
                  <span class="rv-file-icon" :class="fileIconClass(doc)" aria-hidden="true">
                    <i :class="filePiIcon(doc)" />
                  </span>
                  <div class="rv-file-main min-w-0">
                    <strong class="rv-file-name">{{ dash(doc.request_dokumen_nama || doc.request_dokumen_jenis) }}</strong>
                    <span class="rv-file-meta">
                      {{ dash(doc.request_dokumen_jenis) }}
                      <template v-if="doc.request_dokumen_tanggal"> · {{ tgl(doc.request_dokumen_tanggal) }}</template>
                    </span>
                  </div>
                  <a
                    v-if="doc.request_dokumen_url"
                    :href="doc.request_dokumen_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="rv-file-dl"
                    aria-label="Unduh lampiran"
                  >
                    <i class="pi pi-download" aria-hidden="true"></i>
                  </a>
                </li>
              </ul>
              <div v-else class="rv-empty">
                <i class="pi pi-folder-open" aria-hidden="true"></i>
                <p>Belum ada lampiran.</p>
              </div>
            </section>
          </div>

          <div class="rv-bottom-col">
            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Alur Persetujuan</h2>
              <ApprovalFlowStepper :approval="detail.approval" />
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Aktivitas</h2>
              <ActivityTimeline :items="aktivitas" />
            </section>
          </div>
        </div>

        <!-- ── Footer aksi ProcReq ── -->
        <footer v-if="!backToMonitoring" class="rv-footer">
          <Button
            label="Buat Procurement Requisition"
            icon="pi pi-plus"
            size="small"
            class="rv-btn-primary"
            :disabled="!canBuatProcReq"
            @click="buatProcReq"
          />
          <p class="rv-footer-hint">
            <i class="pi pi-info-circle" aria-hidden="true"></i>
            <template v-if="canBuatProcReq">Purchase Request sudah disetujui — klik tombol untuk membuat Procurement Request.</template>
            <template v-else>Dapat dibuat setelah seluruh proses persetujuan selesai.</template>
          </p>
        </footer>
      </template>
    </div>
  </div>
</template>
