<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import Textarea from 'primevue/textarea';
import AppFilePreview from '@/components/ui/AppFilePreview.vue';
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

/** Gabungkan prop tab dan payload di store. Prop kadang kosong di tick pertama (keep-alive). */
function resolvePayload() {
  const fromProps = props.payload && typeof props.payload === 'object' ? { ...props.payload } : {};
  const tabs = modulesStore.tabs.filter((t) => t.module_id === MODULE_ID);
  const active = tabs.find((t) => t.id === modulesStore.activeTab);
  const withId = tabs.find((t) => String(t.payload?.vendor_id ?? '').trim());
  const fromTab =
    (active?.payload && typeof active.payload === 'object' ? { ...active.payload } : null) ||
    (withId?.payload && typeof withId.payload === 'object' ? { ...withId.payload } : null) ||
    {};
  return Object.assign({}, fromTab, fromProps);
}

/** ID penyedia dari payload tab. */
const vendorId = computed(() => String(resolvePayload().vendor_id ?? '').trim());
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

/** Sedang menandai identitas lengkap. */
const markingIdentity = ref(false);
/** Daftar field identitas (satu kolom, dengan diff bila ada). */
const identityFields = computed(() => {
  const fields = detail.value?.identity?.fields;
  return Array.isArray(fields) ? fields : [];
});
/** Identitas sudah ditandai lengkap untuk nilai yang sedang tampil. */
const identityComplete = computed(() => Boolean(detail.value?.identity?.complete));
/** Tinjauan pendaftaran/usulan awal (bukan perbaikan data). */
const isOnboardingReview = computed(() => detail.value?.review_mode !== 'kelengkapan');

/** Tandai section identitas lengkap untuk nilai yang sedang ditinjau. */
async function markIdentity() {
  markingIdentity.value = true;
  try {
    const res = await module(MODULE_ID, 'identity', 'mark', {
      vendor_id: vendorId.value,
    });
    toast.success(res.message || 'Identitas ditandai lengkap.');
    await load();
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    markingIdentity.value = false;
  }
}

/** Muat kelengkapan penyedia. */
async function load() {
  await nextTick();
  const id = vendorId.value;
  if (!id) {
    pageError.value = 'Penyedia belum dipilih.';
    loading.value = false;
    detail.value = null;
    return;
  }
  loading.value = true;
  pageError.value = '';
  try {
    const res = await module(MODULE_ID, 'compliance', 'get', { vendor_id: id });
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
      vendor_id: vendorId.value,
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
      vendor_id: vendorId.value,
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

watch(vendorId, () => {
  void load();
}, { immediate: true });
</script>

<template>
  <div class="module-vendor-compliance-edit">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <template v-else-if="detail">
        <header class="pl-head">
          <div class="min-w-0">
            <h1 class="pl-title">{{ moduleTitle }}</h1>
            <p class="pl-subtitle">{{ vendor.vendor_nama }}<template v-if="vendor.vendor_kode"> · {{ vendor.vendor_kode }}</template></p>
          </div>
          <div class="vce-head-actions">
            <span v-if="vendor.vendor_status" class="drc-status-tag" :class="`drc-status-tag--${vendorTone}`">
              {{ VENDOR_LABEL[vendor.vendor_status] || vendor.vendor_status }}
            </span>
            <Button label="Tutup" icon="pi pi-times" severity="secondary" outlined size="small" @click="closePanel" />
          </div>
        </header>

        <section class="vce-kpis" aria-label="Ringkasan">
          <article class="vce-kpi"><div><span>Terisi</span><strong>{{ detail.percent_filled ?? 0 }}%</strong></div></article>
          <article class="vce-kpi"><div><span>Terverifikasi</span><strong>{{ detail.percent ?? 0 }}%</strong></div></article>
          <article class="vce-kpi"><div><span>Ambang</span><strong>{{ detail.activation_min ?? 90 }}%</strong></div></article>
          <article class="vce-kpi"><div><span>Menunggu</span><strong>{{ counts.pending }}</strong></div></article>
        </section>

        <Message v-if="!isOnboardingReview" severity="info" :closable="false">
          Perbaikan data — tinjau dan setujui setiap kelengkapan yang menunggu. Tidak perlu form identitas atau langkah aktivasi penyedia di sini.
        </Message>

        <section v-if="isOnboardingReview" class="vce-card vce-identity-card" aria-labelledby="vce-identity-title">
          <div class="vce-identity-head">
            <h2 id="vce-identity-title" class="vce-card-title">Identitas penyedia</h2>
            <span v-if="identityComplete" class="drc-status-tag drc-status-tag--ok">Lengkap</span>
            <Button
              v-else
              label="Tandai lengkap"
              icon="pi pi-check"
              size="small"
              :loading="markingIdentity"
              @click="markIdentity"
            />
          </div>
          <dl class="vce-dl vce-dl--stack">
            <template v-for="row in identityFields" :key="row.label">
              <dt>{{ row.label }}</dt>
              <dd>
                <span v-if="row.previous" class="vce-diff">
                  <span class="vce-diff-old">{{ row.previous }}</span>
                  <span class="vce-diff-arrow" aria-hidden="true"> → </span>
                  <span class="vce-diff-new">{{ row.value || '—' }}</span>
                </span>
                <span v-else>{{ row.value || '—' }}</span>
              </dd>
            </template>
          </dl>
        </section>

        <section class="vce-card vce-workspace">
          <aside class="vce-side">
            <h2 class="vce-side-title">Jenis kelengkapan</h2>
            <ul class="vce-list">
              <li v-for="item in jenisList" :key="item.vendor_requirement_type_id">
                <button
                  type="button"
                  class="vce-item"
                  :class="{ 'vce-item--on': item.vendor_requirement_type_id === selected?.vendor_requirement_type_id }"
                  @click="selectedId = item.vendor_requirement_type_id"
                >
                  <span>{{ item.nama }}</span>
                  <small>{{ item.group_nama || item.kode }} · {{ reviewLabel(item.current?.review_status) }}</small>
                </button>
              </li>
            </ul>
          </aside>
          <div class="vce-main">
            <div class="vce-preview">
              <AppFilePreview
                v-if="currentDoc"
                :url="currentDoc.vendor_dokumen_url || ''"
                :file-name="selected?.nama || currentDoc.vendor_dokumen_jenis || ''"
                height="100%"
              />
              <p v-else class="vce-empty">Jenis ini belum punya berkas.</p>
            </div>
            <div v-if="currentDoc" class="vce-decide">
              <p class="vce-meta">
                <span>Versi {{ currentDoc.versi || 1 }}</span>
                <span v-if="currentDoc.vendor_dokumen_nomor">Nomor {{ currentDoc.vendor_dokumen_nomor }}</span>
                <span class="drc-status-tag" :class="`drc-status-tag--${reviewTone(currentDoc.review_status)}`">{{ reviewLabel(currentDoc.review_status) }}</span>
              </p>
              <template v-if="currentDoc.review_status === 'pending_review'">
                <label :for="`cat-${currentDoc.vendor_dokumen_id}`">Catatan tinjauan</label>
                <Textarea
                  :id="`cat-${currentDoc.vendor_dokumen_id}`"
                  v-model="notes[currentDoc.vendor_dokumen_id]"
                  rows="2"
                  class="w-full"
                  size="small"
                  placeholder="Wajib diisi bila meminta revisi atau menolak"
                />
                <div class="vce-actions">
                  <Button label="Setuju" icon="pi pi-check" size="small" :loading="decidingId === currentDoc.vendor_dokumen_id" @click="decide(currentDoc, 'approve')" />
                  <Button label="Revisi" icon="pi pi-pencil" size="small" severity="warn" outlined :loading="decidingId === currentDoc.vendor_dokumen_id" @click="decide(currentDoc, 'revision')" />
                  <Button label="Tolak" icon="pi pi-times" size="small" severity="danger" outlined :loading="decidingId === currentDoc.vendor_dokumen_id" @click="decide(currentDoc, 'reject')" />
                </div>
              </template>
              <div v-if="reviewsFor(currentDoc.vendor_dokumen_id).length" class="vce-history">
                <span>Riwayat</span>
                <p v-for="rev in reviewsFor(currentDoc.vendor_dokumen_id)" :key="rev.vendor_dokumen_review_id">
                  {{ KEPUTUSAN_LABEL[rev.keputusan] || rev.keputusan }}<template v-if="rev.catatan"> — {{ rev.catatan }}</template>
                </p>
              </div>
            </div>
          </div>
        </section>

        <section v-if="isOnboardingReview" class="vce-card vce-foot">
          <div class="vce-foot-note">
            <label for="vce-status-note">Catatan langkah</label>
            <Textarea id="vce-status-note" v-model="statusNote" rows="2" class="w-full" size="small" placeholder="Wajib bila mengembalikan atau menolak penyedia" />
          </div>
          <Button label="Kembalikan" severity="secondary" outlined size="small" :loading="savingStatus" @click="setStatus('kembali')" />
          <Button label="Tolak penyedia" severity="danger" outlined size="small" :loading="savingStatus" @click="setStatus('tolak')" />
          <Button label="Setujui langkah" icon="pi pi-check" size="small" :loading="savingStatus" @click="setStatus('setuju')" />
        </section>
      </template>
    </div>
  </div>
</template>

