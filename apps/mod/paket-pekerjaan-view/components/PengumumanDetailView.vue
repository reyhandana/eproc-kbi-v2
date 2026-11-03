<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import { pengumumanKodeProc, pengumumanStatus, sisaText } from './pekerjaanStatus.js';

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
const emit = defineEmits(['back', 'apply']);

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API + formatter
const { module } = useApi();
const { formatUserFacingError, formatDate } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Detail pengumuman dari server. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Pil status pengumuman. */
const status = computed(() => (data.value ? pengumumanStatus(data.value) : null));
/** Kontak tampil (gabungan yang terisi). */
const kontakText = computed(() => [data.value?.kontak?.nama, data.value?.kontak?.telp, data.value?.kontak?.email].filter(Boolean).join(' · ') || '—');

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
/** Muat detail pengumuman. */
async function load() {
  loadError.value = '';
  try {
    data.value = unwrap(await module(props.moduleId, 'pengumuman', 'get', { paket_id: props.paketId }));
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
      <strong>Detail Pengumuman</strong>
    </nav>

    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 2rem; height: 2rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <!-- ── Hero ── -->
      <section class="pl-d-card pl-d-hero">
        <div class="pl-d-hero-main">
          <span class="pl-d-hero-icon"><i class="pi pi-megaphone" aria-hidden="true"></i></span>
          <div class="min-w-0 pp-pengumuman-cell">
            <span v-if="data.diundang" class="pp-badge-undangan" title="Anda diundang mengikuti pengadaan ini">
              <i class="pi pi-envelope" aria-hidden="true"></i>Undangan
            </span>
            <h1 class="pl-d-title">{{ data.judul }}</h1>
            <p v-if="pengumumanKodeProc(data)" class="pl-d-kode pp-pengumuman-kode">
              {{ pengumumanKodeProc(data) }}<template v-if="Number(data.revisi) > 0"> · revisi {{ data.revisi }}</template>
            </p>
            <p class="pl-d-sub">{{ data.metode_nama || 'Tender' }}</p>
            <RefStatusTag v-if="status" v-bind="status" />
          </div>
        </div>
        <div class="pl-d-hero-side">
          <div class="pl-d-actions">
            <Button label="Kembali" icon="pi pi-arrow-left" severity="secondary" outlined size="small" @click="emit('back')" />
            <Button v-if="data.bisa_apply" label="Apply" icon="pi pi-send" size="small" @click="emit('apply', data)" />
          </div>
          <p v-if="!data.bisa_apply && data.alasan && !data.diundang" class="pp-alasan">{{ data.alasan }}</p>
        </div>
      </section>
      <Message v-if="data.diundang" severity="info" :closable="false" class="pp-undangan-msg">Anda diundang mengikuti pengadaan ini.<template v-if="data.metode_terbuka === false"> Paket ini tidak diumumkan secara terbuka kepada semua penyedia.</template></Message>

      <!-- ── Isi pengumuman ── -->
      <div class="pl-d-grid">
        <div class="pl-d-col">
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-align-left" aria-hidden="true"></i>Uraian</h2>
            <p class="pp-uraian">{{ data.uraian || 'Tidak ada uraian.' }}</p>
          </section>
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-list-check" aria-hidden="true"></i>Persyaratan ({{ data.persyaratan.length }})</h2>
            <p v-if="!data.persyaratan.length" class="pp-muted">Tidak ada persyaratan khusus.</p>
            <ul v-else class="pp-list">
              <li v-for="r in data.persyaratan" :key="r.paket_persyaratan_id">
                {{ r.nama }}<small v-if="r.wajib"> (wajib)</small>
                <span v-if="r.keterangan" class="pp-muted"> — {{ r.keterangan }}</span>
              </li>
            </ul>
          </section>
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-paperclip" aria-hidden="true"></i>Dokumen pengadaan ({{ data.dokumen.length }})</h2>
            <p v-if="!data.dokumen.length" class="pp-muted">Belum ada dokumen yang dapat diunduh.</p>
            <ul v-else class="pp-list">
              <li v-for="(d, i) in data.dokumen" :key="i"><a v-if="d.url" :href="d.url" target="_blank" rel="noopener">{{ d.nama }}</a><template v-else>{{ d.nama }}</template></li>
            </ul>
          </section>
        </div>
        <div class="pl-d-col">
          <section class="pl-d-card">
            <h2 class="pl-d-card-title"><i class="pi pi-calendar" aria-hidden="true"></i>Periode &amp; Kontak</h2>
            <dl class="pl-d-dl">
              <dt>Mulai</dt><dd>{{ tglJam(data.mulai) }}</dd>
              <dt>Batas akhir</dt><dd>{{ tglJam(data.batas_akhir) }} <span class="pp-sisa" :class="{ 'pp-sisa--segera': data.segera }">{{ sisaText(data) }}</span></dd>
              <dt>Kontak</dt><dd>{{ kontakText }}</dd>
              <dt v-if="data.diterbitkan_pada">Diterbitkan</dt><dd v-if="data.diterbitkan_pada">{{ tglJam(data.diterbitkan_pada) }}</dd>
            </dl>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>
