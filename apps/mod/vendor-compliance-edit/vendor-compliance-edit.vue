<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppDocumentPreview from '@/components/ui/AppDocumentPreview.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import './vendor-compliance-edit.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / dispatcher. */
const MODULE_ID = 'vendor-compliance-edit';

/** Label status versi dokumen. */
const REVIEW_LABEL = {
  draft: 'Draf',
  pending_review: 'Menunggu tinjauan',
  approved: 'Disetujui',
  revision_required: 'Perlu revisi',
  rejected: 'Ditolak',
};

/** Label status penyedia. */
const VENDOR_LABEL = {
  draft: 'Draf',
  pending: 'Menunggu verifikasi',
  active: 'Aktif',
  rejected: 'Ditolak',
  deactivated: 'Nonaktif',
  blacklisted: 'Daftar hitam',
};

/** Label keputusan pada riwayat. */
const KEPUTUSAN_LABEL = {
  approve: 'Disetujui',
  revision: 'Diminta revisi',
  reject: 'Ditolak',
};

const props = defineProps({
  /** Payload tab: vendor_id dari daftar penyedia. */
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
const { module } = useApi();
const toast = useToast();
const { formatUserFacingError } = useUtils();
const auth = useAuthStore();
const modulesStore = useModulesStore();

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

/** Metadata modul dari boot. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Judul halaman dari fw_modules. */
const moduleTitle = computed(() => String(fwModule.value?.name ?? '').trim() || 'Tinjauan Kelengkapan');

// ============================================================
// LOCAL STATE
// ============================================================
/** Pesan gagal muat. */
const pageError = ref('');
/** Sedang memuat halaman. */
const loading = ref(true);
/** Sedang menyimpan keputusan versi. */
const decidingId = ref('');
/** Sedang menyimpan status penyedia. */
const savingStatus = ref(false);
/** Payload tinjauan. */
const detail = ref(null);
/** Catatan keputusan per dokumen. */
const notes = ref({});
/** Catatan langkah status penyedia. */
const statusNote = ref('');
/** Jenis yang sedang dipilih di daftar kiri. */
const selectedId = ref('');

/** Penyedia yang sedang ditinjau. */
const vendor = computed(() => detail.value?.vendor ?? {});
/** Daftar jenis katalog beserta versi terkini. */
const jenisList = computed(() => detail.value?.jenis ?? []);
/** Jenis yang sedang dibuka. */
const selected = computed(() => jenisList.value.find((j) => j.vendor_requirement_type_id === selectedId.value) ?? jenisList.value[0] ?? null);
/** Versi yang sedang ditinjau. */
const currentDoc = computed(() => selected.value?.current ?? null);
/** Kelas pil status penyedia. */
const vendorTone = computed(() => {
  const s = String(vendor.value.vendor_status ?? '');
  if (s === 'active') return 'ok';
  if (s === 'rejected' || s === 'blacklisted') return 'bad';
  if (s === 'pending') return 'wait';
  return 'mute';
});
/** Jumlah versi menurut status. */
const counts = computed(() => {
  const rows = (detail.value?.dokumen ?? []);
  return {
    approved: rows.filter((r) => r.review_status === 'approved').length,
    pending: rows.filter((r) => r.review_status === 'pending_review').length,
    revision: rows.filter((r) => r.review_status === 'revision_required' || r.review_status === 'rejected').length,
  };
});
/** Di bawah ambang aktivasi. */
const belowThreshold = computed(() => Number(detail.value?.percent ?? 0) < Number(detail.value?.activation_min ?? 90));

/** Nada pil status versi. */
function reviewTone(status) {
  if (status === 'approved') return 'ok';
  if (status === 'pending_review' || status === 'revision_required') return 'wait';
  if (status === 'rejected') return 'bad';
  return 'mute';
}

/** Label status versi. */
function reviewLabel(status) {
  return REVIEW_LABEL[status] || 'Belum ada berkas';
}

/** Riwayat satu versi. */
function reviewsFor(id) {
  return (detail.value?.reviews ?? []).filter((r) => r.vendor_dokumen_id === id);
}

watch(jenisList, (rows) => {
  if (!rows.some((r) => r.vendor_requirement_type_id === selectedId.value)) {
    const pending = rows.find((r) => r.current?.review_status === 'pending_review');
    selectedId.value = (pending ?? rows[0])?.vendor_requirement_type_id ?? '';
  }
});

/** Muat kelengkapan penyedia. */
async function load() {
  const vendorId = String(props.payload?.vendor_id ?? '').trim();
  if (!vendorId) {
    pageError.value = 'Penyedia belum dipilih.';
    loading.value = false;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'compliance', 'get', { vendor_id: vendorId });
    detail.value = res.result?.vendor ? res.result : res.result?.result ?? res.result;
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Simpan setuju, revisi, atau tolak pada satu versi. */
async function decide(row, decision) {
  const catatan = String(notes.value[row.vendor_dokumen_id] ?? '');
  decidingId.value = row.vendor_dokumen_id;
  try {
    const res = await module(MODULE_ID, 'dokumen', 'decide', {
      vendor_id: props.payload?.vendor_id,
      vendor_dokumen_id: row.vendor_dokumen_id,
      decision,
      catatan,
    });
    toast.success(res.message || 'Keputusan disimpan.');
    await load();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    decidingId.value = '';
  }
}

/** Lanjutkan, tolak, atau kembalikan status penyedia. */
async function setStatus(decision) {
  savingStatus.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'status_set', {
      vendor_id: props.payload?.vendor_id,
      task_id: detail.value?.task_id,
      decision,
      catatan: statusNote.value,
    });
    toast.success(res.message || 'Status diperbarui.');
    await load();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    savingStatus.value = false;
  }
}

/** Tutup tab tinjauan. */
function closePanel() {
  const tabId = modulesStore.activeTab;
  if (tabId) modulesStore.closeTab(tabId);
}

onMounted(load);
</script>

<template>
  <div class="module-vendor-compliance-edit">
    <header class="re-head">
      <span class="re-head-icon"><i class="pi pi-shield" aria-hidden="true"></i></span>
      <div class="min-w-0">
        <h1 class="re-title">{{ pageTitle }}</h1>
        <p class="re-subtitle">{{ pageSubtitle }}</p>
      </div>
      <span v-if="vendor.vendor_status" class="re-head-status drc-status-tag" :class="`drc-status-tag--${vendorTone}`">
        {{ VENDOR_LABEL[vendor.vendor_status] || vendor.vendor_status }}
      </span>
    </header>

    <div class="re-body">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="vce-loading"><ProgressSpinner style="width: 2.5rem; height: 2.5rem" /></div>

      <div v-else-if="detail" class="pld-grid">
        <div class="pld-main">
          <section v-if="!(detail.dokumen || []).length" class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-folder-open" aria-hidden="true"></i>Belum ada kelengkapan</h2>
            <p class="re-subtitle">Penyedia ini belum mengunggah dokumen yang bisa ditinjau.</p>
          </section>

          <section v-for="row in detail.dokumen" :key="row.vendor_dokumen_id" class="pld-card">
            <div class="vce-doc-head">
              <div class="min-w-0">
                <h2 class="vce-doc-title">{{ row.type_nama || row.vendor_dokumen_jenis || 'Dokumen' }}</h2>
                <p class="vce-doc-sub">Versi {{ row.versi || 1 }}<template v-if="row.type_kode"> · {{ row.type_kode }}</template></p>
              </div>
              <span class="drc-status-tag" :class="`drc-status-tag--${reviewTone(row.review_status)}`">
                {{ REVIEW_LABEL[row.review_status] || 'Draf' }}
              </span>
            </div>
            <p class="vce-meta">
              <span v-if="row.vendor_dokumen_nomor">Nomor <strong>{{ row.vendor_dokumen_nomor }}</strong></span>
              <span v-if="row.vendor_dokumen_berlaku_sampai">Berlaku sampai <strong>{{ String(row.vendor_dokumen_berlaku_sampai).slice(0, 10) }}</strong></span>
              <a v-if="row.vendor_dokumen_url" :href="row.vendor_dokumen_url" target="_blank" rel="noopener">Lihat berkas</a>
            </p>
            <label class="re-subtitle" :for="`cat-${row.vendor_dokumen_id}`">Catatan tinjauan</label>
            <Textarea
              :id="`cat-${row.vendor_dokumen_id}`"
              v-model="notes[row.vendor_dokumen_id]"
              rows="2"
              class="w-full"
              size="small"
              placeholder="Wajib diisi bila meminta revisi atau menolak"
            />
            <div class="vce-actions">
              <Button label="Setuju" icon="pi pi-check" size="small" :loading="decidingId === row.vendor_dokumen_id" @click="decide(row, 'approve')" />
              <Button label="Revisi" icon="pi pi-pencil" size="small" severity="warn" outlined :loading="decidingId === row.vendor_dokumen_id" @click="decide(row, 'revision')" />
              <Button label="Tolak" icon="pi pi-times" size="small" severity="danger" outlined :loading="decidingId === row.vendor_dokumen_id" @click="decide(row, 'reject')" />
            </div>
            <div v-if="reviewsFor(row.vendor_dokumen_id).length" class="vce-history">
              <strong>Riwayat</strong>
              <p v-for="rev in reviewsFor(row.vendor_dokumen_id)" :key="rev.vendor_dokumen_review_id">
                {{ KEPUTUSAN_LABEL[rev.keputusan] || rev.keputusan }}<template v-if="rev.catatan"> — {{ rev.catatan }}</template>
              </p>
            </div>
          </section>
        </div>

        <aside class="pld-side">
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-chart-bar" aria-hidden="true"></i>Ringkasan</h2>
            <div class="vce-meter" aria-hidden="true"><span :style="{ width: meterWidth }"></span></div>
            <p class="vce-doc-sub">{{ detail.percent }}% terverifikasi · ambang {{ detail.activation_min }}%</p>
            <div class="vce-sum-row"><span>Total versi</span><strong>{{ counts.total }}</strong></div>
            <div class="vce-sum-row"><span>Disetujui</span><strong>{{ counts.approved }}</strong></div>
            <div class="vce-sum-row"><span>Menunggu</span><strong>{{ counts.pending }}</strong></div>
            <div class="vce-sum-row"><span>Revisi atau ditolak</span><strong>{{ counts.revision }}</strong></div>
            <p v-if="detail.critical_missing?.length" class="vce-doc-sub">Item kritis belum disetujui: {{ detail.critical_missing.join(', ') }}</p>
          </section>
          <section class="pld-card">
            <h2 class="pld-card-title"><i class="pi pi-building" aria-hidden="true"></i>Penyedia</h2>
            <div class="vce-sum-row"><span>Kode</span><strong>{{ vendor.vendor_kode || '—' }}</strong></div>
            <div class="vce-sum-row"><span>NPWP</span><strong>{{ vendor.vendor_npwp || '—' }}</strong></div>
            <div class="vce-sum-row"><span>Status</span><strong>{{ VENDOR_LABEL[vendor.vendor_status] || '—' }}</strong></div>
          </section>
        </aside>
      </div>
    </div>

    <footer class="re-footer">
      <div class="re-footer-note">
        <Textarea v-model="statusNote" rows="2" class="w-full" size="small" placeholder="Catatan langkah (wajib bila mengembalikan atau menolak penyedia)" />
      </div>
      <Button label="Tutup" severity="secondary" outlined size="small" @click="closePanel" />
      <Button label="Kembalikan" severity="secondary" outlined size="small" :loading="savingStatus" :disabled="loading || !detail" @click="setStatus('kembali')" />
      <Button label="Tolak penyedia" severity="danger" outlined size="small" :loading="savingStatus" :disabled="loading || !detail" @click="setStatus('tolak')" />
      <Button label="Setujui langkah" icon="pi pi-check" size="small" :loading="savingStatus" :disabled="loading || !detail" @click="setStatus('setuju')" />
    </footer>
  </div>
</template>
