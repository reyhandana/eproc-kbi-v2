<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, nextTick, ref, watch } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import Tab from 'primevue/tab';
import TabList from 'primevue/tablist';
import Tabs from 'primevue/tabs';
import Textarea from 'primevue/textarea';
import AppFilePreview from '@/components/ui/AppFilePreview.vue';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useSwal } from '@/composables/useSwal';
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
  revision_required: 'Diminta Revisi',
  rejected: 'Ditolak',
};

/** Label status penyedia. */
const VENDOR_LABEL = {
  draft: 'Draf',
  pending: 'Proses Verifikasi',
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
const { confirm } = useSwal();
const { formatUserFacingError, formatDate } = useUtils();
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
/** Payload tinjauan. */
const detail = ref(null);
/** Catatan keputusan per dokumen. */
const notes = ref({});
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
/** Jenis yang masuk antrean sesi ini, supaya yang baru disetujui tetap terlihat. */
const reviewQueueIds = ref([]);

/** Status yang tampil di daftar jenis. */
function listStatusOf(item) {
  return String(item?.list_status || item?.current?.review_status || '');
}

watch(jenisList, (rows) => {
  const ids = new Set(reviewQueueIds.value);
  for (const row of rows) {
    if (listStatusOf(row) === 'pending_review') ids.add(row.vendor_requirement_type_id);
  }
  reviewQueueIds.value = [...ids];
}, { immediate: true });

/** Jenis yang menunggu, yang diminta revisi, plus yang disetujui pada sesi ini. */
const visibleJenis = computed(() => jenisList.value.filter((item) => {
  const status = listStatusOf(item);
  if (status === 'pending_review' || status === 'revision_required') return true;
  return status === 'approved' && reviewQueueIds.value.includes(item.vendor_requirement_type_id);
}));
/** Jenis yang sedang dibuka. */
const selected = computed(() => visibleJenis.value.find((j) => j.vendor_requirement_type_id === selectedId.value) ?? visibleJenis.value[0] ?? null);
/** Versi yang sedang ditinjau. */
const currentDoc = computed(() => selected.value?.current ?? null);
/** Tiga periode pajak atau keuangan yang ditinjau bersama. */
const periodDocs = computed(() => (Array.isArray(selected.value?.periode) ? selected.value.periode : []));
/** Tab periode yang sedang dibuka. */
const periodTab = ref('');
/** Nama bulan singkat untuk label tab. */
const BULAN_PENDEK = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
/** Berkas yang sedang dipratinjau: tab periode, atau versi tunggal. */
const previewDoc = computed(() => {
  if (periodDocs.value.length > 1) {
    return periodDocs.value.find((d) => d.vendor_dokumen_id === periodTab.value) ?? periodDocs.value[0] ?? null;
  }
  return currentDoc.value;
});
/** Tombol keputusan tampil bila periode belum seluruhnya disetujui, atau versi tunggal masih menunggu. */
const showDecide = computed(() => {
  if (periodDocs.value.length > 1) return periodDocs.value.some((d) => String(d.review_status ?? '') !== 'approved');
  return String(previewDoc.value?.review_status ?? '') === 'pending_review';
});
/** Kunci catatan: satu untuk seluruh periode, atau per berkas. */
const noteKey = computed(() => (
  periodDocs.value.length > 1
    ? `periode:${selected.value?.vendor_requirement_type_id ?? ''}`
    : String(previewDoc.value?.vendor_dokumen_id ?? '')
));

/** Label tab, misalnya Okt 2025. */
function periodLabel(doc) {
  const key = String(doc?.period_key ?? '');
  const match = key.match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const nama = BULAN_PENDEK[Number(match[2]) - 1];
    if (nama) return `${nama} ${match[1]}`;
  }
  return String(doc?.vendor_dokumen_nomor || doc?.vendor_dokumen_jenis || 'Periode');
}

/** Penanda audited pada berkas keuangan yang sedang dibuka. */
function docPenanda(doc) {
  const kode = String(doc?.type_kode ?? '');
  if (kode === 'LAP_KEUANGAN_AUDIT') return 'Audited';
  if (kode === 'LAP_KEUANGAN_NONAUDIT') return 'Non-Audited';
  return '';
}

watch(periodDocs, (rows) => {
  if (!rows.some((d) => d.vendor_dokumen_id === periodTab.value)) {
    periodTab.value = rows[0]?.vendor_dokumen_id ?? '';
  }
});
/** Kelas pil status penyedia. */
const vendorTone = computed(() => {
  const s = String(vendor.value.vendor_status ?? '');
  if (s === 'active') return 'ok';
  if (s === 'rejected' || s === 'blacklisted') return 'bad';
  if (s === 'pending') return 'wait';
  return 'mute';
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

/** Baris keterangan unggah: nama pengunggah dan waktu berkas yang ditinjau. */
function unggahLabel(item) {
  const doc = item?.current;
  if (!doc) return '';
  const nama = String(doc.uploader_nama ?? '').trim();
  const waktu = doc.created_at ? formatDate(doc.created_at, 'DM3Y_JAM') : '';
  if (!nama && !waktu) return '';
  if (!nama) return waktu;
  if (!waktu) return `Diunggah oleh ${nama}`;
  return `Diunggah oleh ${nama} · ${waktu}`;
}

/** Riwayat satu versi. */
function reviewsFor(id) {
  return (detail.value?.reviews ?? []).filter((r) => r.vendor_dokumen_id === id);
}

watch(visibleJenis, (rows) => {
  if (!rows.some((r) => r.vendor_requirement_type_id === selectedId.value)) {
    const pending = rows.find((r) => listStatusOf(r) === 'pending_review');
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
/** Ada nilai identitas yang berbeda dari data resmi terakhir. */
const identityChanged = computed(() => Boolean(detail.value?.identity?.changed));
/** Tinjauan pendaftaran/usulan awal (bukan perbaikan data). */
const isOnboardingReview = computed(() => detail.value?.review_mode !== 'kelengkapan');
/** Persen butir wajib yang sudah disetujui. */
const verifikasi = computed(() => {
  const row = detail.value?.verifikasi;
  return {
    percent: Number(row?.percent ?? 0),
    belum: Array.isArray(row?.belum) ? row.belum : [],
    bolehAktifkan: Boolean(row?.boleh_aktifkan),
  };
});
/** Persen seluruh bagian profil yang sudah terisi. */
const kelengkapan = computed(() => Number(detail.value?.kelengkapan?.percent ?? 0));
/** Penyedia sudah berstatus aktif. */
const sudahAktif = computed(() => String(vendor.value.vendor_status ?? '') === 'active');
/** Keterangan boleh diisi hanya saat tombol Aktifkan vendor aktif. */
const bolehIsiAktivasi = computed(() => verifikasi.value.bolehAktifkan && !sudahAktif.value);

/** Keterangan aktivasi yang diisi reviewer pada sesi ini. */
const finalNote = ref('');
/** Sesi tinjauan yang catatan di atas mengikutinya. */
const catatanSesi = ref('');
/** Sedang mengaktifkan penyedia. */
const savingFinal = ref(false);

/** Aktifkan penyedia setelah semua kelengkapan wajib disetujui. */
async function aktifkanVendor() {
  if (!verifikasi.value.bolehAktifkan || sudahAktif.value) return;
  const ok = await confirm('Aktifkan vendor?', 'Penyedia akan berstatus Aktif setelah semua kelengkapan wajib disetujui.', 'Ya, aktifkan');
  if (!ok) return;
  savingFinal.value = true;
  try {
    const res = await module(MODULE_ID, 'vendor', 'finalize', {
      vendor_id: vendorId.value,
      vendor_status: 'active',
      catatan: finalNote.value.trim(),
    });
    toast.success(res.message || 'Penyedia diaktifkan.');
    const tabId = modulesStore.activeTab;
    window.dispatchEvent(new CustomEvent('fw:vendor-activated', { detail: { vendor_id: vendorId.value } }));
    await modulesStore.openModule('vendor-approval');
    if (tabId) modulesStore.closeTab(tabId);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    savingFinal.value = false;
  }
}

/** Konfirmasi setuju atau tolak sebelum keputusan dikirim. */
async function confirmDecision(kind, subject) {
  if (kind === 'tolak') {
    return confirm(`Tolak ${subject}?`, 'Keputusan ini tercatat pada riwayat tinjauan.', 'Ya, tolak');
  }
  return confirm(`Setujui ${subject}?`, 'Keputusan ini tercatat pada riwayat tinjauan.', 'Ya, setujui');
}

/** Tandai section identitas lengkap untuk nilai yang sedang ditinjau. */
async function markIdentity() {
  const ok = await confirmDecision('setuju', 'perubahan identitas');
  if (!ok) return;
  markingIdentity.value = true;
  try {
    const res = await module(MODULE_ID, 'identity', 'mark', {
      vendor_id: vendorId.value,
    });
    toast.success(res.message || 'Perubahan identitas disetujui.');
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
    const sesi = `${id}:${String(detail.value?.aktivasi_sesi ?? '')}`;
    if (sesi !== catatanSesi.value) {
      catatanSesi.value = sesi;
      finalNote.value = '';
    }
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Simpan setuju, revisi, atau tolak. Periode pajak/keuangan diputuskan sekaligus. */
async function decide(row, decision) {
  const batch = periodDocs.value.length > 1 ? periodDocs.value : [];
  const ids = batch.length ? batch.map((d) => d.vendor_dokumen_id) : [row?.vendor_dokumen_id].filter(Boolean);
  if (!ids.length) return;
  if (decision === 'approve' || decision === 'reject') {
    const nama = batch.length
      ? `${batch.length} ${selected.value?.nama || 'laporan'}`
      : String(selected.value?.nama || 'berkas ini');
    const ok = await confirmDecision(decision === 'reject' ? 'tolak' : 'setuju', nama);
    if (!ok) return;
  }
  const catatan = String(notes.value[noteKey.value] ?? '');
  decidingId.value = noteKey.value;
  try {
    const res = await module(MODULE_ID, 'dokumen', 'decide', {
      vendor_id: vendorId.value,
      vendor_dokumen_id: ids[0],
      vendor_dokumen_ids: ids,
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

        <div class="vce-split">
          <section class="vce-card vce-identity-card" aria-labelledby="vce-identity-title">
            <div class="vce-identity-head">
              <h2 id="vce-identity-title" class="vce-card-title">Identitas penyedia</h2>
              <span v-if="identityChanged && !identityComplete" class="drc-status-tag drc-status-tag--wait">Ada perubahan</span>
              <span v-else-if="identityComplete && (identityChanged || isOnboardingReview)" class="drc-status-tag drc-status-tag--ok">Disetujui</span>
            </div>
            <dl class="vce-dl vce-dl--stack">
              <template v-for="row in identityFields" :key="row.label">
                <dt>{{ row.label }}</dt>
                <dd>
                  <span v-if="row.previous" class="vce-diff">
                    <span class="vce-diff-old">{{ row.previous }}</span>
                    <span class="vce-diff-arrow" aria-hidden="true"> → </span>
                    <span class="vce-diff-new">{{ row.value || '—' }}</span>
                    <span class="vce-diff-tag">Diubah</span>
                  </span>
                  <span v-else>{{ row.value || '—' }}</span>
                </dd>
              </template>
            </dl>
            <div v-if="!identityComplete && (identityChanged || isOnboardingReview)" class="vce-identity-foot">
              <Button
                label="Setujui"
                icon="pi pi-check"
                size="small"
                :loading="markingIdentity"
                @click="markIdentity"
              />
            </div>
          </section>

          <section class="vce-card vce-progress" aria-labelledby="vce-progress-title">
            <h2 id="vce-progress-title" class="vce-card-title">Ringkasan</h2>
            <div class="vce-meter-block">
              <div class="vce-progress-head">
                <span>Verifikasi wajib</span>
                <span class="vce-progress-num">{{ verifikasi.percent }}%</span>
              </div>
              <div class="vce-meter" role="img" :aria-label="`Verifikasi wajib ${verifikasi.percent} persen`">
                <span :style="{ width: `${verifikasi.percent}%` }" :class="{ 'is-done': verifikasi.percent >= 100 }"></span>
              </div>
              <p v-if="verifikasi.belum.length" class="vce-final-hint">Belum disetujui: {{ verifikasi.belum.join(', ') }}.</p>
              <p v-else class="vce-empty-note">Semua kelengkapan wajib sudah disetujui.</p>
            </div>
            <div class="vce-meter-block">
              <div class="vce-progress-head">
                <span>Kelengkapan vendor</span>
                <span class="vce-progress-num">{{ kelengkapan }}%</span>
              </div>
              <div class="vce-meter" role="img" :aria-label="`Kelengkapan vendor ${kelengkapan} persen`">
                <span :style="{ width: `${kelengkapan}%` }" :class="{ 'is-done': kelengkapan >= 100 }"></span>
              </div>
              <p class="vce-empty-note">Mencakup seluruh bagian, termasuk yang tidak wajib.</p>
            </div>
          </section>
        </div>

        <section v-if="visibleJenis.length" class="vce-card vce-workspace">
          <aside class="vce-side">
            <h2 class="vce-side-title">Review dokumen</h2>
            <ul class="vce-list">
              <li v-for="item in visibleJenis" :key="item.vendor_requirement_type_id">
                <button
                  type="button"
                  class="vce-item"
                  :class="{ 'vce-item--on': item.vendor_requirement_type_id === selected?.vendor_requirement_type_id }"
                  @click="selectedId = item.vendor_requirement_type_id"
                >
                  <span class="vce-item-line">
                    <span class="vce-item-title">{{ item.nama }}</span>
                    <span v-if="item.penanda" class="vce-penanda">{{ item.penanda }}</span>
                    <span class="vce-item-badge drc-status-tag" :class="`drc-status-tag--${reviewTone(listStatusOf(item))}`">{{ reviewLabel(listStatusOf(item)) }}</span>
                  </span>
                  <small v-if="unggahLabel(item)" class="vce-item-upload">{{ unggahLabel(item) }}</small>
                </button>
              </li>
            </ul>
          </aside>
          <div class="vce-main">
            <Tabs v-if="periodDocs.length > 1" v-model:value="periodTab" class="vce-period-tabs">
              <TabList>
                <Tab v-for="doc in periodDocs" :key="doc.vendor_dokumen_id" :value="doc.vendor_dokumen_id">
                  {{ periodLabel(doc) }}
                </Tab>
              </TabList>
            </Tabs>
            <div class="vce-preview">
              <AppFilePreview
                v-if="previewDoc"
                :url="previewDoc.vendor_dokumen_url || ''"
                :file-name="selected?.nama || previewDoc.vendor_dokumen_jenis || ''"
                height="100%"
              />
              <p v-else class="vce-empty">Jenis ini belum punya berkas.</p>
            </div>
            <div v-if="previewDoc" class="vce-decide">
              <p class="vce-meta">
                <span v-if="periodDocs.length <= 1">Versi {{ previewDoc.versi || 1 }}</span>
                <span v-if="docPenanda(previewDoc)" class="vce-penanda">{{ docPenanda(previewDoc) }}</span>
                <span v-if="previewDoc.vendor_dokumen_nomor">Nomor {{ previewDoc.vendor_dokumen_nomor }}</span>
                <span class="drc-status-tag" :class="`drc-status-tag--${reviewTone(previewDoc.review_status)}`">{{ reviewLabel(previewDoc.review_status) }}</span>
              </p>
              <p v-if="periodDocs.length > 1" class="vce-period-note">Satu keputusan berlaku untuk {{ periodDocs.length }} laporan sekaligus.</p>
              <template v-if="showDecide">
                <label :for="`cat-${noteKey}`">Catatan tinjauan</label>
                <Textarea
                  :id="`cat-${noteKey}`"
                  v-model="notes[noteKey]"
                  rows="2"
                  class="w-full"
                  size="small"
                  placeholder="Wajib diisi bila meminta revisi atau menolak"
                />
                <div class="vce-actions">
                  <Button label="Setuju" icon="pi pi-check" size="small" :loading="decidingId === noteKey" @click="decide(previewDoc, 'approve')" />
                  <Button label="Revisi" icon="pi pi-pencil" size="small" severity="warn" outlined :loading="decidingId === noteKey" @click="decide(previewDoc, 'revision')" />
                  <Button label="Tolak" icon="pi pi-times" size="small" severity="danger" outlined :loading="decidingId === noteKey" @click="decide(previewDoc, 'reject')" />
                </div>
              </template>
              <div v-if="reviewsFor(previewDoc.vendor_dokumen_id).length" class="vce-history">
                <span>Riwayat</span>
                <p v-for="rev in reviewsFor(previewDoc.vendor_dokumen_id)" :key="rev.vendor_dokumen_review_id">
                  {{ KEPUTUSAN_LABEL[rev.keputusan] || rev.keputusan }}<template v-if="rev.catatan"> — {{ rev.catatan }}</template>
                </p>
              </div>
            </div>
          </div>
        </section>

        <section class="vce-card vce-final" aria-labelledby="vce-final-title">
          <div class="vce-final-head">
            <h2 id="vce-final-title" class="vce-card-title">Aktivasi penyedia</h2>
            <span class="drc-status-tag" :class="`drc-status-tag--${vendorTone}`">
              {{ VENDOR_LABEL[vendor.vendor_status] || vendor.vendor_status || '—' }}
            </span>
          </div>
          <p v-if="sudahAktif" class="vce-empty-note">Penyedia sudah aktif.</p>
          <p v-else-if="verifikasi.belum.length" class="vce-final-hint">
            Aktifkan vendor tersedia setelah {{ verifikasi.belum.join(', ') }} disetujui.
          </p>
          <div class="vce-field">
            <label for="vce-final-note">Keterangan</label>
            <Textarea
              id="vce-final-note"
              v-model="finalNote"
              rows="3"
              class="w-full"
              size="small"
              auto-resize
              maxlength="2000"
              placeholder="Ringkas hasil pemeriksaan, bila perlu."
              :disabled="!bolehIsiAktivasi"
            />
            <p class="vce-final-count">{{ String(finalNote || '').length }}/2000</p>
          </div>
          <div class="vce-final-actions">
            <Button
              label="Aktifkan vendor"
              icon="pi pi-check"
              size="small"
              :loading="savingFinal"
              :disabled="!bolehIsiAktivasi"
              @click="aktifkanVendor"
            />
          </div>
        </section>
      </template>
    </div>
  </div>
</template>

