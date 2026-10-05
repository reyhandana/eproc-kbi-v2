<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, onUnmounted, ref } from 'vue';
import Button from 'primevue/button';
import ProgressSpinner from 'primevue/progressspinner';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useRbac } from '@/composables/useRbac';
import { useSwal } from '@/composables/useSwal';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import { useAuthStore } from '@/stores/auth';
import { useModulesStore } from '@/stores/modules';
import RefStatusTag from './components/RefStatusTag.vue';
import TahapPanel from './components/TahapPanel.vue';
import TahapStepper from './components/TahapStepper.vue';
import './paket-detail.css';

// ============================================================
// PROPS
// ============================================================
const props = defineProps({
  /** Payload pembuka: paket_id, initial_tahap, from_module_id. */
  payload: { type: Object, default: null },
});

// ============================================================
// COMPOSABLES
// ============================================================
/** ID modul = folder / RBAC / dispatcher. */
const MODULE_ID = 'paket-detail';

// Dispatcher API + RBAC + toast + konfirmasi + formatter + store
const { module } = useApi();
const { can } = useRbac(MODULE_ID);
const toast = useToast();
const { confirm } = useSwal();
const { formatUserFacingError, formatRupiah } = useUtils();
const auth = useAuthStore();
const modulesStore = useModulesStore();

// ============================================================
// HEADER MODUL (metadata fw_modules dari boot)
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

/** Baris fw_modules untuk layar ini. */
const fwModule = computed(() => findAuthModuleById(auth.modules, MODULE_ID));
/** Grup menu untuk breadcrumb: segmen nama pada fw_modules.menu. */
const breadcrumbGroup = computed(() => {
  const head = String(fwModule.value?.menu ?? '').split('/')[0];
  const parts = head.split(';');
  return String((parts.length > 1 ? parts[1] : parts[0]) ?? '').trim();
});

// ============================================================
// STATE
// ============================================================
/** paket_id yang ditampilkan. */
const paketId = computed(() => String(props.payload?.paket_id ?? '').trim());
/** Hasil proses_get: { paket, tahapan, kpi }. */
const proses = ref(null);
/** Hasil tahap_get tahap terpilih. */
const tahapData = ref(null);
/** paket_tahap_id terpilih. */
const activeId = ref('');
/** Error muat halaman (AppPageAlert). */
const pageError = ref('');
/** Spinner muat proses. */
const loading = ref(true);
/** Spinner muat ringkasan tahap. */
const tahapLoading = ref(false);
/** Sedang menjalankan aksi tahap / umumkan. */
const busy = ref(false);

// ============================================================
// COMPUTED
// ============================================================
/** Header paket. */
const paket = computed(() => proses.value?.paket ?? {});
/** Tahapan berurutan. */
const tahapan = computed(() => proses.value?.tahapan ?? []);
/** KPI proses. */
const kpi = computed(() => proses.value?.kpi ?? {});
/** Baris tahap terpilih. */
const activeTahap = computed(() => tahapan.value.find((t) => t.paket_tahap_id === activeId.value) ?? null);
/** Tombol Umumkan: paket draft + hak akses. */
const canPublish = computed(() => paket.value.paket_status === 'draft' && can('paket_publish'));

// ============================================================
// HELPERS
// ============================================================
/** Rupiah atau strip. */
function money(v) {
  return v == null || v === '' ? '—' : formatRupiah(Number(v));
}

/** Kembalikan payload result (array/objek) dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Tahap awal: dari payload, kalau tidak tahap berjalan, kalau tidak yang pertama belum selesai. */
function pickInitialTahap() {
  const byKode = tahapan.value.find((t) => t.tahap_kode === props.payload?.initial_tahap);
  const ongoing = tahapan.value.find((t) => t.paket_tahap_status === 'ongoing');
  const pending = tahapan.value.find((t) => t.paket_tahap_status === 'pending');
  return (byKode ?? ongoing ?? pending ?? tahapan.value[0])?.paket_tahap_id ?? '';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat ringkasan tahap terpilih. */
async function loadTahap() {
  tahapData.value = null;
  if (!activeId.value) return;
  tahapLoading.value = true;
  try {
    const res = await module(MODULE_ID, 'tahap', 'get', { paket_tahap_id: activeId.value });
    tahapData.value = unwrap(res);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    tahapLoading.value = false;
  }
}

/** Muat proses paket; `keepActive` mempertahankan tahap terpilih setelah aksi. */
async function load(keepActive = false) {
  pageError.value = '';
  if (!paketId.value) {
    pageError.value = 'Paket tidak ditemukan. Buka halaman ini dari daftar paket.';
    loading.value = false;
    return;
  }
  loading.value = !proses.value;
  try {
    const res = await module(MODULE_ID, 'proses', 'get', { paket_id: paketId.value });
    proses.value = unwrap(res);
    if (!keepActive || !tahapan.value.some((t) => t.paket_tahap_id === activeId.value)) {
      activeId.value = pickInitialTahap();
    }
    await loadTahap();
  } catch (e) {
    pageError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

/** Pilih tahap di stepper. */
async function handleSelect(id) {
  activeId.value = id;
  await loadTahap();
}

/** Jalankan aksi tahap (open/close) lalu muat ulang; tahap berikutnya tidak otomatis dibuka. */
async function runStage(action, extra = {}, okText = '') {
  if (!activeTahap.value) return;
  busy.value = true;
  try {
    await module(MODULE_ID, 'stage', action, { paket_tahap_id: activeTahap.value.paket_tahap_id, ...extra });
    if (okText) toast.success(okText);
    window.dispatchEvent(new CustomEvent('fw:paket-saved', { detail: { pk: paketId.value } }));
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Buka tahap terpilih. */
async function handleOpenStage() {
  await runStage('open', {}, 'Tahap dibuka');
}

/** Tutup tahap terpilih setelah konfirmasi. */
async function handleCloseStage() {
  const ok = await confirm('Tutup tahap?', `Tahap "${activeTahap.value?.tahap_nama}" akan ditutup.`, 'Ya, tutup');
  if (!ok) return;
  await runStage('close', {}, 'Tahap ditutup');
}

/** Lewati tahap opsional setelah konfirmasi. */
async function handleSkipStage() {
  const ok = await confirm('Lewati tahap?', `Tahap "${activeTahap.value?.tahap_nama}" bersifat opsional dan akan dilewati.`, 'Ya, lewati');
  if (!ok) return;
  await runStage('close', { skip: true }, 'Tahap dilewati');
}

/** Umumkan paket (draft → diumumkan). */
async function handlePublish() {
  const ok = await confirm('Umumkan paket?', `Paket "${paket.value.paket_judul}" akan diumumkan.`, 'Ya, umumkan');
  if (!ok) return;
  busy.value = true;
  try {
    await module(MODULE_ID, 'paket', 'publish', { paket_id: paketId.value });
    toast.success('Paket diumumkan');
    window.dispatchEvent(new CustomEvent('fw:paket-saved', { detail: { pk: paketId.value } }));
    await load(true);
  } catch (e) {
    toast.error(formatUserFacingError(e));
  } finally {
    busy.value = false;
  }
}

/** Buka modul proses (tab) dengan paket ini sudah terpilih. */
function handleOpenModule(link) {
  modulesStore.openModule(
    { module_id: link.module_id, name: link.label, icon: 'pi pi-external-link' },
    false,
    { paket_id: paketId.value, paket_tahap_id: activeTahap.value?.paket_tahap_id, title: paket.value.paket_judul, from_module_id: MODULE_ID },
    true,
  );
}

/** Muat ulang saat paket berubah dari modul lain. */
function onPaketSaved(e) {
  if (e?.detail?.pk && String(e.detail.pk) !== paketId.value) return;
  if (!busy.value) load(true);
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(() => {
  window.addEventListener('fw:paket-saved', onPaketSaved);
  load();
});
onUnmounted(() => window.removeEventListener('fw:paket-saved', onPaketSaved));
</script>

<template>
  <div class="module-paket-detail">
    <div class="pl-page">
      <AppPageAlert v-if="pageError">{{ pageError }}</AppPageAlert>
      <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>

      <template v-else-if="proses">
        <!-- ── Breadcrumb ── -->
        <nav class="pl-crumbs" aria-label="Breadcrumb">
          <span v-if="breadcrumbGroup">{{ breadcrumbGroup }}</span>
          <i v-if="breadcrumbGroup" class="pi pi-angle-right" aria-hidden="true"></i>
          <strong>Detail Paket Pengadaan</strong>
        </nav>

        <!-- ── Hero ── -->
        <section class="pl-d-card pl-d-hero">
          <div class="pl-d-hero-main">
            <span class="pl-d-hero-icon"><i class="pi pi-sitemap" aria-hidden="true"></i></span>
            <div class="min-w-0">
              <h1 class="pl-d-title">{{ paket.paket_judul }}</h1>
              <p v-if="paket.paket_kode" class="pl-d-kode">{{ paket.paket_kode }}<template v-if="Number(paket.paket_tender_ke) > 1"> • Tender ke-{{ paket.paket_tender_ke }}</template></p>
              <p class="pl-d-sub">{{ paket.unit_nama || 'Unit belum diisi' }} • {{ paket.metode_nama || 'Metode belum diisi' }}<template v-if="paket.pic_nama"> • PIC {{ paket.pic_nama }}</template></p>
              <RefStatusTag :status="paket.paket_status" />
            </div>
          </div>
          <div class="pl-d-hero-side">
            <div class="pl-d-actions">
              <Button v-if="canPublish" label="Umumkan Paket" icon="pi pi-megaphone" size="small" :loading="busy" @click="handlePublish" />
            </div>
            <div class="pl-d-stats">
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--blue"><i class="pi pi-calculator" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">HPS</span><strong>{{ money(paket.paket_hps) }}</strong></div>
              </div>
              <div class="pl-d-stat">
                <span class="pl-d-stat-icon pl-d-tone--purple"><i class="pi pi-database" aria-hidden="true"></i></span>
                <div><span class="pl-d-stat-label">Pagu</span><strong>{{ money(paket.paket_pagu) }}</strong></div>
              </div>
            </div>
          </div>
        </section>

        <!-- ── KPI proses ── -->
        <div class="pd-kpi">
          <section class="pl-d-card">
            <span class="pl-d-stat-label">Progres tahapan</span>
            <strong>{{ kpi.selesai }} dari {{ kpi.total }} tahap ({{ kpi.persen }}%)</strong>
            <div class="pd-progress" role="progressbar" :aria-valuenow="kpi.persen" aria-valuemin="0" aria-valuemax="100"><span :style="{ width: `${kpi.persen}%` }"></span></div>
          </section>
          <section class="pl-d-card"><span class="pl-d-stat-label">Tahap berjalan</span><strong>{{ kpi.aktif || 'Belum ada' }}</strong></section>
          <section class="pl-d-card"><span class="pl-d-stat-label">Penyedia diundang</span><strong>{{ kpi.vendor_diundang }}</strong></section>
          <section class="pl-d-card"><span class="pl-d-stat-label">Penawaran masuk</span><strong>{{ kpi.penawaran_masuk }}</strong></section>
          <section class="pl-d-card"><span class="pl-d-stat-label">Pemenang</span><strong>{{ kpi.pemenang || 'Belum ditetapkan' }}</strong></section>
        </div>

        <!-- ── Stepper + panel tahap ── -->
        <section class="pl-d-card">
          <p v-if="!tahapan.length" class="pd-empty">Paket ini belum memiliki tahapan. Tahapan dibuat setelah paket diumumkan.</p>
          <TahapStepper v-else :tahapan="tahapan" :active-id="activeId" @select="handleSelect" />
        </section>
        <TahapPanel
          v-if="activeTahap"
          :module-id="MODULE_ID"
          :tahap="activeTahap"
          :data="tahapData"
          :loading="tahapLoading"
          :busy="busy"
          :paket-status="paket.paket_status"
          @open="handleOpenStage"
          @close="handleCloseStage"
          @skip="handleSkipStage"
          @open-module="handleOpenModule"
          @changed="load(true)"
        />
      </template>
    </div>
  </div>
</template>
