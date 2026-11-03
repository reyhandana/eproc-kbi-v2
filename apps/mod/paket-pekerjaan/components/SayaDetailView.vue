<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useProcurementProcessVendor } from '@/composables/useProcurementProcessVendor';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import TahapVendorPanel from './TahapVendorPanel.vue';
import { JENIS_LABEL, SAYA_STATUS, SUMBER_LABEL } from './pekerjaanStatus.js';
import { TAHAP_STATUS } from './stages/statusTone.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_id yang ditampilkan. */
  paketId: { type: String, required: true },
  /** Grup menu + nama modul untuk breadcrumb. */
  breadcrumbGroup: { type: String, default: '' },
  breadcrumbCurrent: { type: String, default: '' },
});
const emit = defineEmits(['back']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter + buka kertas kerja tahapan
const { module } = useApi();
const { formatUserFacingError, formatDate } = useUtils();
const { openProcurementProcessVendor } = useProcurementProcessVendor(props.moduleId);

// ============================================================
// STATE
// ============================================================
/** Detail keikutsertaan dari server. */
const data = ref(null);
/** Tahapan yang tampil untuk penyedia + tahap terpilih. */
const tahapan = ref([]);
const activeId = ref('');
/** Galat memuat tahapan (tidak menggagalkan halaman). */
const tahapError = ref('');
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Tahap terpilih. */
const activeTahap = computed(() => tahapan.value.find((t) => t.paket_tahap_id === activeId.value) ?? null);

// ============================================================
// HELPERS
// ============================================================
/** Payload result dari respons dispatcher. */
function unwrap(res) {
  return res?.result?.result ?? res?.result;
}

/** Tanggal + jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Tahap awal: tahap interaktif yang berjalan, lalu tahap berjalan, lalu yang pertama. */
function pickInitial(list) {
  return (list.find((t) => t.status === 'ongoing' && t.interaktif) ?? list.find((t) => t.status === 'ongoing') ?? list[0])?.paket_tahap_id ?? '';
}

/** Muat tahapan paket (tanpa mengganti tahap terpilih bila masih ada). */
async function loadTahapan() {
  tahapError.value = '';
  try {
    tahapan.value = unwrap(await module(props.moduleId, 'tahap', 'list', { paket_id: props.paketId })) ?? [];
    if (!tahapan.value.some((t) => t.paket_tahap_id === activeId.value)) activeId.value = pickInitial(tahapan.value);
  } catch (e) {
    // Galat tahapan tidak menggagalkan halaman detail.
    tahapan.value = [];
    tahapError.value = formatUserFacingError(e);
  }
}

/** Muat detail keikutsertaan + tahapan. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, 'saya', 'get', { paket_id: props.paketId }));
    await loadTahapan();
  } catch (e) {
    loadError.value = formatUserFacingError(e);
  } finally {
    loading.value = false;
  }
}

// ============================================================
// LIFECYCLE
// ============================================================
onMounted(load);
</script>

<template>
  <div class="pl-page">
    <nav class="pl-crumbs" aria-label="Breadcrumb">
      <i class="pi pi-home" aria-hidden="true"></i>
      <template v-if="breadcrumbGroup"><i class="pi pi-angle-right" aria-hidden="true"></i><span>{{ breadcrumbGroup }}</span></template>
      <span class="pl-crumbs-sep">/</span>
      <a href="#" @click.prevent="emit('back')">{{ breadcrumbCurrent || 'Paket Pekerjaan' }}</a>
      <i class="pi pi-angle-right" aria-hidden="true"></i>
      <strong>Paket Saya</strong>
    </nav>

    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <!-- ── Hero ── -->
      <section class="pl-d-card pl-d-hero">
        <div class="pl-d-hero-main">
          <span class="pl-d-hero-icon"><i class="pi pi-briefcase" aria-hidden="true"></i></span>
          <div class="min-w-0">
            <h1 class="pl-d-title">{{ data.paket_judul }}</h1>
            <p class="pl-d-sub">{{ data.metode_nama || 'Tender' }} • {{ SUMBER_LABEL[data.sumber] || data.sumber }}<template v-if="data.apply_pada"> pada {{ formatDate(data.apply_pada, 'DM3Y') }}</template></p>
            <RefStatusTag v-bind="SAYA_STATUS[data.status] || {}" />
          </div>
        </div>
        <div class="pl-d-hero-side">
          <div class="pl-d-actions">
            <Button
              label="Kertas Kerja"
              icon="pi pi-sitemap"
              size="small"
              @click="openProcurementProcessVendor({ paket_id: paketId, paket_judul: data.paket_judul, paket_kode: data.paket_kode })"
            />
            <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
          </div>
        </div>
      </section>

      <!-- ── Ikuti tahapan: stepper + panel tahap ── -->
      <section class="pl-d-card" aria-label="Tahapan pengadaan">
        <h2 class="pl-d-card-title"><i class="pi pi-sitemap" aria-hidden="true"></i>Tahapan Pengadaan</h2>
        <Message v-if="tahapError" severity="error" :closable="false">{{ tahapError }}</Message>
        <p v-else-if="!tahapan.length" class="pp-muted">Tahapan belum tersedia untuk Anda.</p>
        <ol v-else class="pp-steps">
          <li v-for="t in tahapan" :key="t.paket_tahap_id">
            <button type="button" class="pp-step" :class="{ 'pp-step--on': t.paket_tahap_id === activeId, 'pp-step--done': t.status === 'closed' }" :aria-current="t.paket_tahap_id === activeId ? 'step' : undefined" @click="activeId = t.paket_tahap_id">
              <i :class="(TAHAP_STATUS[t.status] || {}).icon || 'pi pi-circle'" aria-hidden="true"></i>{{ t.nama }}<small v-if="t.interaktif"> · aksi</small>
            </button>
          </li>
        </ol>
      </section>
      <TahapVendorPanel v-if="activeTahap" :module-id="moduleId" :tahap="activeTahap" @changed="loadTahapan" />

      <div class="pl-d-grid">
        <div class="pl-d-col">
          <!-- ── Persyaratan terkirim ── -->
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-list-check" aria-hidden="true"></i>Persyaratan yang Anda kirim ({{ data.dokumen.length }})</h2>
            <p v-if="!data.dokumen.length" class="pp-muted">{{ data.sumber === 'undangan' ? 'Anda diundang langsung oleh panitia, tanpa pengiriman persyaratan.' : 'Tidak ada persyaratan yang dikirim.' }}</p>
            <div v-else class="pl-table-scroll">
              <table class="pd-table">
                <thead><tr><th>Persyaratan</th><th>Pemenuhan</th><th>Berkas</th></tr></thead>
                <tbody>
                  <tr v-for="(d, i) in data.dokumen" :key="i">
                    <td>{{ d.persyaratan_nama }}</td>
                    <td>{{ JENIS_LABEL[d.dokumen_jenis] || d.dokumen_jenis }}<span v-if="d.dokumen_nomor" class="pl-sub">No. {{ d.dokumen_nomor }}</span></td>
                    <td><a v-if="d.dokumen_url" :href="d.dokumen_url" target="_blank" rel="noopener">{{ d.dokumen_nama || 'Lihat berkas' }}</a><template v-else>{{ d.dokumen_nama || '—' }}</template></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
          <section v-if="data.apply" class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-shield" aria-hidden="true"></i>Pakta Integritas</h2>
            <p class="pp-muted">Dikirim pada {{ tglJam(data.apply.paket_apply_pakta_pada) }} (versi {{ data.apply.paket_apply_pakta_versi }}).</p>
            <p v-if="data.apply.paket_apply_pakta_url" class="pp-muted">
              <a :href="data.apply.paket_apply_pakta_url" target="_blank" rel="noopener noreferrer">Lihat pakta tandatangan basah</a>
              <template v-if="data.apply.paket_apply_pakta_draft_url">
                · <a :href="data.apply.paket_apply_pakta_draft_url" target="_blank" rel="noopener noreferrer">PDF generate sistem</a>
              </template>
            </p>
          </section>
        </div>
        <div class="pl-d-col">
        </div>
      </div>
    </template>
  </div>
</template>
