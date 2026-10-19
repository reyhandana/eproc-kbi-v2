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
import { useRequestEdit } from '@/composables/useRequestEdit';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import ApprovalTimeline from './components/ApprovalTimeline.vue';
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

// Dispatcher API + RBAC view/edit + toast + konfirmasi + formatter + store tab
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const { can: canEdit } = useRbac('request-edit');
const toast = useToast();
const { confirm, confirmDelete } = useSwal();
const { formatUserFacingError, formatRupiah, formatDate } = useUtils();
const { openRequestEdit } = useRequestEdit(MODULE_ID);
const auth = useAuthStore();
const modulesStore = useModulesStore();

// ============================================================
// HEADER MODUL (breadcrumb dari fw_modules modul daftar `request`)
// ============================================================
/** Cari node modul di pohon boot berdasarkan module_id. */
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

/** Baris fw_modules modul daftar (untuk grup menu breadcrumb). */
const listModule = computed(() => findAuthModuleById(auth.modules, 'request'));
/** Grup menu untuk breadcrumb (segmen nama pada fw_modules.menu). */
const breadcrumbGroup = computed(() => {
  const head = String(listModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});
/** Label breadcrumb modul daftar: singkatan dalam kurung pada nama, atau nama utuh. */
const breadcrumbCurrent = computed(() => {
  const name = String(listModule.value?.name ?? '').trim() || 'Request';
  const m = name.match(/\(([^)]+)\)\s*$/);
  return m ? m[1] : name;
});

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
/** Form mandiri aktif. */
const standaloneActive = computed(
  () => summary.value?.standalone_active !== false && summary.value?.request_form !== 'embedded_in_letter',
);
/** Tombol Ubah hanya untuk draft/revisi. */
const showEdit = computed(() => standaloneActive.value && canEdit('request_update') && canEditStatus(status.value));
/** Tampilkan "tidak ditemukan" bila tab dibuka tanpa id. */
const showNotFound = computed(() => !loading.value && !requestId.value);

/** Aksi menu Proses Lanjutan menurut status + hak akses. */
const menuItems = computed(() => {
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

/** Selisih pagu dan HPS (positif = masih ada ruang anggaran). */
const selisih = computed(() => {
  const pagu = detail.value?.request_pagu;
  if (pagu == null || pagu === '') return null;
  return Number(pagu) - Number(hpsTampilan.value ?? 0);
});
/** Jumlah dokumen pendukung. */
const jumlahDokumen = computed(() => (detail.value?.dokumen ?? []).length);
/** Field pelaksanaan/anggaran tambahan (request_detail + fallback header). */
const reqExtra = computed(() => {
  const r = detail.value;
  if (!r) return {};
  const d = r.detail && typeof r.detail === 'object' ? r.detail : {};
  return {
    ...d,
    request_lokasi: d.request_lokasi ?? r.request_lokasi,
  };
});
/** Tampilan target mulai pengadaan (tanggal atau teks legacy). */
const jadwalMulaiLabel = computed(() => {
  const d = reqExtra.value;
  if (d.request_tgl_mulai_pengadaan) return tgl(d.request_tgl_mulai_pengadaan);
  const legacy = String(d.request_target_pelaksanaan ?? '').trim();
  if (legacy && !d.request_tgl_selesai_pengadaan) return legacy;
  return '—';
});
/** Tampilan target selesai pengadaan. */
const jadwalSelesaiLabel = computed(() => {
  const d = reqExtra.value;
  return d.request_tgl_selesai_pengadaan ? tgl(d.request_tgl_selesai_pengadaan) : '—';
});
/** Kontrak lumpsum (satu lingkup + satu baris) bila jenis kontrak lumsum. */
const isLumpsumView = computed(() => {
  const s = String(reqExtra.value.request_jenis_kontrak ?? '').trim().toLowerCase();
  return s === 'lumsum' || s === 'lumpsum';
});
/** HPS tampilan: header request_hps atau jumlah subtotal rincian. */
const hpsTampilan = computed(() => {
  const r = detail.value;
  if (!r) return null;
  const dariHeader = r.request_hps;
  if (dariHeader != null && dariHeader !== '' && Number(dariHeader) > 0) return Number(dariHeader);
  const dariRincian = (r.lingkup ?? []).reduce((sum, row) => sum + lingkupTotal(row), 0);
  return dariRincian > 0 ? dariRincian : dariHeader;
});
/** Tahun request (tanggal pengajuan, fallback tanggal dibuat). */
const tahun = computed(() => {
  const t = detail.value?.request_tanggal || detail.value?.created_at;
  const y = t ? new Date(t).getFullYear() : NaN;
  return Number.isFinite(y) ? y : '';
});
/** Label status turunan PR terhadap Procurement Request. */
const alokasiLabel = computed(() => {
  const m = { belum: 'Belum diproses menjadi Procurement Request.', sebagian: 'Diproses sebagian menjadi Procurement Request.', penuh: 'Seluruh jumlah sudah diproses menjadi Procurement Request.' };
  return m[detail.value?.alokasi_status] || m.belum;
});
/** Aktivitas terakhir. */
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

/** Normalisasi tampilan sumber anggaran (CAPEX/OPEX); data lama tetap apa adanya. */
function formatSumberAnggaran(val) {
  const s = String(val ?? '').trim();
  if (!s) return '—';
  const low = s.toLowerCase();
  if (low === 'capex') return 'CAPEX';
  if (low === 'opex') return 'OPEX';
  return s;
}

function dash(val) {
  const s = val == null ? '' : String(val).trim();
  return s || '—';
}

/** Tanggal panjang atau strip. */
function tgl(v) {
  return v ? formatDate(v, 'DMY') : '—';
}

/** Jumlah subtotal rincian satu lingkup. */
function lingkupTotal(row) {
  return (row?.items || []).reduce((sum, it) => sum + Number(it.request_lingkup_item_subtotal || 0), 0);
}

/** Buka menu Proses Lanjutan. */
function toggleMenu(event) {
  menuRef.value?.toggle(event);
}

/** Tutup tab detail ini (kembali ke daftar). */
function goBack() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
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

      <div v-if="showNotFound" class="pl-d-empty">
        <i class="pi pi-search" aria-hidden="true"></i>
        <p>Request tidak ditemukan. Buka dari daftar request.</p>
      </div>

      <template v-else-if="detail">
        <!-- ── Breadcrumb ── -->
        <nav class="pl-crumbs" aria-label="Breadcrumb">
          <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
          <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
          <button type="button" class="pl-crumb-link" @click="goBack">{{ breadcrumbCurrent }}</button>
          <i class="pi pi-angle-right" aria-hidden="true"></i>
          <strong>Detail Request</strong>
        </nav>

        <!-- ── Hero ── -->
        <section class="pl-d-card pl-d-hero">
          <div class="pl-d-hero-main">
            <span class="pl-d-hero-icon"><i class="pi pi-file-plus" aria-hidden="true"></i></span>
            <div class="min-w-0">
              <h1 class="pl-d-title">{{ detail.request_judul }}</h1>
              <p v-if="detail.request_nomor" class="pl-d-kode">{{ detail.request_nomor }}</p>
              <p class="pl-d-sub">
                {{ detail.unit_nama || detail.unit_id || 'Unit belum diisi' }}<template v-if="tahun"><span aria-hidden="true"> • </span>Tahun {{ tahun }}</template>
              </p>
              <RefStatusTag :status="status" />
            </div>
          </div>

          <div class="pl-d-hero-side">
            <div class="pl-d-actions">
              <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="goBack" />
              <Button v-if="showEdit" label="Ubah" icon="pi pi-pencil" outlined size="small" @click="openRequestEdit(detail)" />
              <Button
                v-if="menuItems.length"
                label="Proses Lanjutan"
                icon="pi pi-angle-down"
                icon-pos="right"
                size="small"
                :loading="busy"
                aria-haspopup="true"
                @click="toggleMenu"
              />
              <Menu ref="menuRef" :model="menuItems" popup />
            </div>
            <div class="pl-d-stats">
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-calculator" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(hpsTampilan) }}</strong></div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-database" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(detail.request_pagu) }}</strong></div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-chart-pie" aria-hidden="true"></i></span>
                <div>
                  <span class="pl-d-stat-label">Selisih Pagu</span>
                  <strong>{{ money(selisih) }}</strong>
                </div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-paperclip" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">Dokumen</span><strong>{{ jumlahDokumen }}</strong></div>
              </div>
            </div>
          </div>
        </section>

        <Message v-if="catatanApprover" severity="warn" :closable="false">
          {{ status === 'ditolak' ? 'Request ditolak.' : 'Request dikembalikan untuk revisi.' }} {{ catatanApprover }}
        </Message>
        <Message v-else-if="status === 'pending'" severity="info" :closable="false">
          Request sedang menunggu persetujuan dan tidak dapat diubah sampai ada keputusan.
        </Message>

        <div class="pl-d-grid">
          <!-- ── Kolom kiri ── -->
          <div class="pl-d-col">
            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-file" aria-hidden="true"></i>Informasi Request</h2>
              <div class="rv-fields rv-fields--2">
                <div class="rv-field">
                  <span class="rv-label">Nomor Request</span>
                  <div class="rv-value">{{ dash(detail.request_nomor) }}</div>
                </div>
                <div class="rv-field">
                  <span class="rv-label">Tanggal Pengajuan</span>
                  <div class="rv-value rv-value--icon"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(detail.request_tanggal) }}</div>
                </div>
                <div class="rv-field">
                  <span class="rv-label">Unit Pemohon</span>
                  <div class="rv-value">{{ dash(detail.unit_nama || detail.unit_id) }}</div>
                </div>
                <div class="rv-field rv-span-2">
                  <span class="rv-label">Nama Kegiatan</span>
                  <div class="rv-value rv-value--strong">{{ dash(detail.request_judul) }}</div>
                </div>
                <div class="rv-field rv-span-2 rv-field--area">
                  <span class="rv-label">Deskripsi</span>
                  <div class="rv-value">{{ detail.request_deskripsi || '—' }}</div>
                </div>
              </div>
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-wallet" aria-hidden="true"></i>Anggaran</h2>
              <div class="rv-fields rv-fields--2">
                <div class="rv-field">
                  <span class="rv-label">Sumber Anggaran</span>
                  <div class="rv-value">{{ formatSumberAnggaran(detail.request_sumber_anggaran) }}</div>
                </div>
                <div class="rv-field">
                  <span class="rv-label">Pagu Anggaran</span>
                  <div class="rv-value rv-value--money">{{ money(detail.request_pagu) }}</div>
                </div>
                <div class="rv-field">
                  <span class="rv-label">HPS</span>
                  <div class="rv-value rv-value--money">{{ money(hpsTampilan) }}</div>
                  <span class="rv-hint">Total otomatis dari rincian kebutuhan.</span>
                </div>
              </div>
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal &amp; Pelaksanaan</h2>
              <div class="rv-fields rv-fields--2">
                <div class="rv-field rv-span-2">
                  <span class="rv-label">Lokasi Pekerjaan</span>
                  <div class="rv-value">{{ dash(reqExtra.request_lokasi) }}</div>
                </div>
                <div class="rv-field">
                  <span class="rv-label">Target mulai pengadaan</span>
                  <div class="rv-value rv-value--icon"><i class="pi pi-calendar" aria-hidden="true"></i>{{ jadwalMulaiLabel }}</div>
                </div>
                <div class="rv-field">
                  <span class="rv-label">Target selesai pengadaan</span>
                  <div class="rv-value rv-value--icon"><i class="pi pi-calendar" aria-hidden="true"></i>{{ jadwalSelesaiLabel }}</div>
                </div>
              </div>
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Lingkup &amp; Rincian</h2>
              <Message v-if="isLumpsumView" severity="info" :closable="false" class="rv-lumpsum-msg">
                Kontrak lumpsum: satu ruang lingkup dan satu baris kebutuhan. HPS = subtotal baris itu.
              </Message>
              <p v-if="!(detail.lingkup || []).length" class="ap-timeline-empty">Belum ada ruang lingkup.</p>
              <article v-for="(row, i) in detail.lingkup || []" :key="row.request_lingkup_id || i" class="pl-d-lingkup">
                <p class="rv-lingkup-head">Ruang lingkup {{ i + 1 }}</p>
                <div class="rv-fields rv-fields--2 rv-lingkup-meta">
                  <div class="rv-field rv-span-2">
                    <span class="rv-label">Nama ruang lingkup</span>
                    <div class="rv-value">{{ dash(row.request_lingkup_nama) }}</div>
                  </div>
                  <div class="rv-field rv-span-2 rv-field--area">
                    <span class="rv-label">Uraian</span>
                    <div class="rv-value">{{ row.request_lingkup_uraian || '—' }}</div>
                  </div>
                </div>
                <p class="rv-rincian-head">Rincian kebutuhan</p>
                <div class="pl-table-scroll">
                  <DataTable :value="row.items || []" data-key="request_lingkup_item_id" size="small">
                    <template #empty><div class="pl-empty">Belum ada rincian.</div></template>
                    <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                    <Column field="request_lingkup_item_nama" header="Barang/Jasa" />
                    <Column field="request_lingkup_item_spesifikasi" header="Spesifikasi" />
                    <Column header="Jumlah" style="width: 5rem">
                      <template #body="{ data }">
                        <span class="pl-d-qty">{{ data.request_lingkup_item_qty ?? '—' }}</span>
                      </template>
                    </Column>
                    <Column field="request_lingkup_item_satuan" header="Satuan" style="width: 5.5rem" />
                    <Column header="Harga satuan" style="width: 9rem">
                      <template #body="{ data }">{{ money(data.request_lingkup_item_harga_satuan) }}</template>
                    </Column>
                    <Column header="Subtotal" style="width: 8.5rem">
                      <template #body="{ data }">{{ money(data.request_lingkup_item_subtotal) }}</template>
                    </Column>
                  </DataTable>
                </div>
                <p class="pl-d-lingkup-total">Subtotal: <strong>{{ money(lingkupTotal(row)) }}</strong></p>
              </article>
              <p v-if="(detail.lingkup || []).length" class="pl-d-lingkup-total">Total HPS: <strong>{{ money(hpsTampilan) }}</strong></p>
            </section>

            <section v-if="(detail.proc_req || []).length" class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-clipboard" aria-hidden="true"></i>Procurement Request</h2>
              <p class="pl-sub">{{ alokasiLabel }}</p>
              <ul class="pl-d-files">
                <li v-for="p in detail.proc_req" :key="p.proc_req_id">
                  <i class="pi pi-clipboard" aria-hidden="true"></i>
                  <div class="min-w-0">
                    <strong>{{ p.proc_req_nomor || 'Procurement Request' }}</strong>
                    <span class="pl-sub">{{ p.proc_req_judul }} • {{ Number(p.qty) }} dialokasikan • {{ p.proc_req_status }}</span>
                  </div>
                </li>
              </ul>
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen Pendukung</h2>
              <div class="pl-table-scroll">
                <DataTable :value="detail.dokumen || []" data-key="request_dokumen_id" size="small">
                  <template #empty>
                    <div class="pl-d-empty rv-dokumen-empty">
                      <i class="pi pi-folder-open" aria-hidden="true"></i>
                      <p>Belum ada dokumen pendukung.</p>
                    </div>
                  </template>
                  <Column field="request_dokumen_jenis" header="Jenis" style="min-width: 8rem" />
                  <Column header="Nomor" style="min-width: 7rem">
                    <template #body="{ data }">{{ dash(data.request_dokumen_nomor) }}</template>
                  </Column>
                  <Column header="Nama" style="min-width: 9rem">
                    <template #body="{ data }">{{ dash(data.request_dokumen_nama) }}</template>
                  </Column>
                  <Column header="Tanggal" style="width: 7rem">
                    <template #body="{ data }">{{ data.request_dokumen_tanggal ? tgl(data.request_dokumen_tanggal) : '—' }}</template>
                  </Column>
                  <Column header="Publik" style="width: 5.5rem">
                    <template #body="{ data }">
                      <Tag v-if="data.request_dokumen_publik" value="Ya" severity="success" />
                      <span v-else class="pl-sub">Tidak</span>
                    </template>
                  </Column>
                  <Column header="" style="width: 3.5rem">
                    <template #body="{ data }">
                      <a
                        v-if="data.request_dokumen_url"
                        :href="data.request_dokumen_url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="pl-icon-btn"
                        aria-label="Buka dokumen"
                      ><i class="pi pi-external-link" aria-hidden="true"></i></a>
                    </template>
                  </Column>
                </DataTable>
              </div>
            </section>
          </div>

          <!-- ── Kolom kanan ── -->
          <div class="pl-d-col">
            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-history" aria-hidden="true"></i>Riwayat Persetujuan</h2>
              <ApprovalTimeline :approval="detail.approval" />
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Aktivitas Terakhir</h2>
              <p v-if="!aktivitas.length" class="ap-timeline-empty">Belum ada aktivitas.</p>
              <ul v-else class="pl-d-activity">
                <li v-for="(a, i) in aktivitas" :key="i">
                  <span class="pl-d-act-icon" :class="`pl-d-act--${a.nada}`"><i :class="a.ikon" aria-hidden="true"></i></span>
                  <div class="pl-d-act-main">
                    <strong>{{ a.judul }}</strong>
                    <span>Oleh {{ a.aktor_nama || 'Sistem' }}</span>
                  </div>
                  <time class="pl-d-act-time">{{ formatDate(a.waktu, 'DMY_JAM') }}</time>
                </li>
              </ul>
            </section>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>
