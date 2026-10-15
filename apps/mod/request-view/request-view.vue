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
import UserAvatar from './components/UserAvatar.vue';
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
  return Number(pagu) - Number(detail.value?.request_hps ?? 0);
});
/** Jumlah lampiran. */
const jumlahLampiran = computed(() => (detail.value?.dokumen ?? []).length);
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

/** Teks kosong → em dash. */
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
                <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(detail.request_hps) }}</strong></div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-database" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(detail.request_pagu) }}</strong></div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--green"><i class="pi pi-chart-pie" aria-hidden="true"></i></span>
                <div>
                  <span class="pl-d-stat-label">{{ detail.plan_item ? 'Saldo Paket RUP' : 'Selisih Pagu' }}</span>
                  <strong>{{ detail.plan_item ? money(detail.plan_item.plan_item_saldo) : money(selisih) }}</strong>
                </div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--red"><i class="pi pi-paperclip" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">Lampiran</span><strong>{{ jumlahLampiran }}</strong></div>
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
              <dl class="pl-d-dl">
                <dt>Paket RUP</dt><dd>{{ detail.plan_item ? detail.plan_item.plan_item_nama : '—' }}</dd>
                <dt>Tanggal Pengajuan</dt><dd class="pl-d-date"><i class="pi pi-calendar" aria-hidden="true"></i>{{ tgl(detail.request_tanggal) }}</dd>
                <dt>Unit Pemohon</dt><dd>{{ dash(detail.unit_nama || detail.unit_id) }}</dd>
                <dt>Pemohon / PIC</dt>
                <dd class="pl-d-person">
                  <template v-if="detail.request_pic"><UserAvatar :name="detail.request_pic" size="sm" />{{ detail.request_pic }}</template>
                  <template v-else>—</template>
                </dd>
                <dt>Jenis Pengadaan</dt><dd>{{ dash(detail.jenis_pengadaan?.jenis_pengadaan_nama) }}</dd>
                <dt>Kategori</dt><dd>{{ dash(detail.request_kategori) }}</dd>
                <dt>Metode</dt>
                <dd>{{ detail.metode ? `${detail.metode.metode_nama} (${detail.metode.metode_kode})` : '—' }}</dd>
                <dt>Sumber Anggaran</dt><dd>{{ dash(detail.request_sumber_anggaran) }}</dd>
                <dt>Kode Anggaran</dt><dd>{{ dash(detail.request_kode_anggaran) }}</dd>
                <dt>Lokasi Pekerjaan</dt><dd>{{ dash(detail.request_lokasi) }}</dd>
                <dt>Target Pelaksanaan</dt><dd>{{ dash(detail.detail?.request_target_pelaksanaan) }}</dd>
                <dt>Jangka Waktu</dt><dd>{{ dash(detail.detail?.request_jangka_waktu) }}</dd>
                <dt>Jenis Kontrak</dt><dd>{{ dash(detail.detail?.request_jenis_kontrak) }}</dd>
                <dt>Cara Pembayaran</dt><dd>{{ dash(detail.detail?.request_cara_pembayaran) }}</dd>
                <dt>Kebutuhan TKDN</dt><dd>{{ dash(detail.detail?.request_tkdn) }}</dd>
                <dt>PIC Teknis</dt><dd>{{ dash(detail.detail?.request_pic_teknis) }}</dd>
              </dl>
              <div class="pl-d-uraian">
                <span class="pl-d-uraian-label"><i class="pi pi-file-edit" aria-hidden="true"></i>Deskripsi</span>
                <p>{{ detail.request_deskripsi || '—' }}</p>
              </div>
              <div v-if="detail.detail?.request_justifikasi" class="pl-d-uraian">
                <span class="pl-d-uraian-label"><i class="pi pi-comment" aria-hidden="true"></i>Justifikasi Penunjukan</span>
                <p>{{ detail.detail.request_justifikasi }}</p>
                <p v-if="detail.detail?.request_penunjukan_ke" class="pl-sub">Ditunjuk ke: {{ detail.detail.request_penunjukan_ke }}</p>
              </div>
            </section>

            <section class="pl-d-card">
              <h2 class="pl-d-card-title"><i class="pi pi-list" aria-hidden="true"></i>Lingkup &amp; Rincian</h2>
              <p v-if="!(detail.lingkup || []).length" class="ap-timeline-empty">Belum ada ruang lingkup.</p>
              <article v-for="(row, i) in detail.lingkup || []" :key="row.request_lingkup_id || i" class="pl-d-lingkup">
                <h3>{{ row.request_lingkup_nama || `Lingkup ${i + 1}` }}</h3>
                <p v-if="row.request_lingkup_uraian" class="pl-sub">{{ row.request_lingkup_uraian }}</p>
                <div class="pl-table-scroll">
                  <DataTable :value="row.items || []" data-key="request_lingkup_item_id" size="small">
                    <template #empty><div class="pl-empty">Belum ada rincian.</div></template>
                    <Column header="No" style="width: 3rem"><template #body="{ index }">{{ index + 1 }}</template></Column>
                    <Column field="request_lingkup_item_nama" header="Barang/Jasa" />
                    <Column field="request_lingkup_item_spesifikasi" header="Spesifikasi" />
                    <Column field="request_lingkup_item_qty" header="Qty" />
                    <Column field="request_lingkup_item_satuan" header="Satuan" />
                    <Column header="Harga Satuan"><template #body="{ data }">{{ money(data.request_lingkup_item_harga_satuan) }}</template></Column>
                    <Column header="Subtotal"><template #body="{ data }">{{ money(data.request_lingkup_item_subtotal) }}</template></Column>
                  </DataTable>
                </div>
                <p class="pl-d-lingkup-total">Subtotal: <strong>{{ money(lingkupTotal(row)) }}</strong></p>
              </article>
              <p v-if="(detail.lingkup || []).length" class="pl-d-lingkup-total">Total HPS: <strong>{{ money(detail.request_hps) }}</strong></p>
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
              <div v-if="!jumlahLampiran" class="pl-d-empty">
                <i class="pi pi-folder-open" aria-hidden="true"></i>
                <p>Belum ada dokumen pendukung.</p>
              </div>
              <ul v-else class="pl-d-files">
                <li v-for="d in detail.dokumen" :key="d.request_dokumen_id">
                  <i class="pi pi-file" aria-hidden="true"></i>
                  <div class="min-w-0">
                    <strong>{{ d.request_dokumen_nama || d.request_dokumen_jenis || 'Dokumen' }}</strong>
                    <span class="pl-sub">{{ d.request_dokumen_jenis || '—' }}</span>
                  </div>
                  <a
                    v-if="d.request_dokumen_url"
                    :href="d.request_dokumen_url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="pl-icon-btn"
                    aria-label="Buka dokumen"
                  ><i class="pi pi-external-link" aria-hidden="true"></i></a>
                </li>
              </ul>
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
