<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, onMounted, ref, watch } from 'vue';
import Message from 'primevue/message';
import ProgressSpinner from 'primevue/progressspinner';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from '../RefStatusTag.vue';
import { SUMBER_LABEL } from '../pekerjaanStatus.js';
import { TAHAP_STATUS } from './statusTone.js';
import { useTahapApi } from './tahapApi.js';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** paket_tahap_id tahap yang ditampilkan. */
  paketTahapId: { type: String, required: true },
  /** Kode tahap (menentukan blok yang tampil). */
  kode: { type: String, required: true },
});

// ============================================================
// COMPOSABLES
// ============================================================
// Dispatcher API tahap + formatter
const api = useTahapApi(props.moduleId, () => props.paketTahapId);
const { formatDate, formatRupiah, formatUserFacingError } = useUtils();

// ============================================================
// STATE
// ============================================================
/** Tampilan tahap dari server. */
const data = ref(null);
/** Spinner muat + galat muat. */
const loading = ref(true);
const loadError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Pil status tahap. */
const status = computed(() => TAHAP_STATUS[data.value?.tahap_status] || null);
/** Hasil penetapan untuk penyedia. */
const hasil = computed(() => data.value?.hasil ?? null);

// ============================================================
// HELPERS
// ============================================================
/** Tanggal + jam atau strip. */
function tglJam(v) {
  return v ? formatDate(v, 'HARI_DMY_JAM') : '—';
}

// ============================================================
// HANDLERS
// ============================================================
/** Muat tampilan tahap lihat-saja. */
async function load() {
  loadError.value = '';
  try {
    data.value = (await api.get()).data;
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
watch(() => props.paketTahapId, () => {
  loading.value = true;
  void load();
});
</script>

<template>
  <div class="pp-section">
    <div v-if="loading" class="pl-loading"><ProgressSpinner style="width: 1.75rem; height: 1.75rem" /></div>
    <Message v-else-if="loadError" severity="error" :closable="false">{{ loadError }}</Message>

    <template v-else-if="data">
      <p v-if="status"><RefStatusTag v-bind="status" /></p>
      <p v-if="data.keterangan" class="pp-muted">{{ data.keterangan }}</p>

      <!-- ── Hasil penetapan ── -->
      <section v-if="hasil" class="pl-d-card">
        <h2 class="pl-d-card-title"><i class="pi pi-trophy" aria-hidden="true"></i>Hasil untuk Anda</h2>
        <p v-if="hasil.hasil === 'belum'" class="pp-muted">Pemenang belum ditetapkan.</p>
        <template v-else>
          <p><RefStatusTag :label="hasil.hasil === 'menang' ? 'Anda ditetapkan sebagai pemenang' : 'Anda tidak terpilih sebagai pemenang'" :tone="hasil.hasil === 'menang' ? 'active' : 'inactive'" :icon="hasil.hasil === 'menang' ? 'pi pi-trophy' : 'pi pi-times-circle'" /></p>
          <p class="pp-muted">Ditetapkan {{ tglJam(hasil.ditetapkan_pada) }}</p>
          <p v-if="hasil.surat_url"><a :href="hasil.surat_url" target="_blank" rel="noopener">Unduh surat penetapan</a></p>
        </template>
      </section>

      <!-- ── Kontrak / PO-SPK milik penyedia pemenang ── -->
      <section v-if="data.kontrak" class="pl-d-card">
        <h2 class="pl-d-card-title"><i class="pi pi-file-edit" aria-hidden="true"></i>Kontrak Anda</h2>
        <dl class="pl-d-dl">
          <dt>Nomor</dt><dd>{{ data.kontrak.nomor || '—' }}</dd>
          <dt>Nilai</dt><dd><strong>{{ data.kontrak.nilai != null ? formatRupiah(Number(data.kontrak.nilai)) : '—' }}</strong></dd>
          <dt>Periode</dt><dd>{{ data.kontrak.mulai ? formatDate(data.kontrak.mulai, 'DM3Y') : '…' }} – {{ data.kontrak.selesai ? formatDate(data.kontrak.selesai, 'DM3Y') : '…' }}</dd>
          <dt v-if="data.kontrak.po_spk">PO/SPK</dt><dd v-if="data.kontrak.po_spk">{{ data.kontrak.po_spk.status || '—' }}</dd>
        </dl>
        <p class="pd-sub">Dokumen ({{ data.kontrak.dokumen.length }})</p>
        <p v-if="!data.kontrak.dokumen.length" class="pp-muted">Belum ada dokumen.</p>
        <ul v-else class="pp-list">
          <li v-for="(d, i) in data.kontrak.dokumen" :key="i"><a v-if="d.url" :href="d.url" target="_blank" rel="noopener">{{ d.nama || `Versi ${d.versi}` }}</a><template v-else>{{ d.nama || `Versi ${d.versi}` }}</template></li>
        </ul>
      </section>
      <Message v-else-if="['po_spk', 'kontrak', 'agreement', 'bast'].includes(kode)" severity="info" :closable="false">Belum ada kontrak atas nama Anda pada paket ini.</Message>

      <!-- ── Keikutsertaan ── -->
      <section v-if="data.keikutsertaan" class="pl-d-card">
        <h2 class="pl-d-card-title"><i class="pi pi-id-card" aria-hidden="true"></i>Keikutsertaan Anda</h2>
        <p>{{ SUMBER_LABEL[data.keikutsertaan.sumber] || '—' }}<template v-if="data.keikutsertaan.pada"> pada {{ tglJam(data.keikutsertaan.pada) }}</template></p>
      </section>

      <Message v-if="kode === 'klarifikasi_negosiasi'" :severity="data.ikut ? 'warn' : 'info'" :closable="false">{{ data.ikut ? 'Anda termasuk penyedia yang dipanggil untuk klarifikasi/negosiasi. Panitia akan menghubungi Anda.' : 'Anda belum dipanggil untuk klarifikasi/negosiasi.' }}</Message>
    </template>
  </div>
</template>
