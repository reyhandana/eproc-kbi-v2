<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { onMounted, ref } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';
import AppPageAlert from '@/components/ui/AppPageAlert.vue';
import { useApi } from '@/composables/useApi';
import { useToast } from '@/composables/useToast';
import { useUtils } from '@/composables/useUtils';
import './vendor-compliance-edit.css';

// ============================================================
// CONSTANTS
// ============================================================
/** ID modul = folder / dispatcher. */
const MODULE_ID = 'vendor-compliance-edit';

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

// ============================================================
// LOCAL STATE
// ============================================================
/** Pesan gagal muat. */
const pageError = ref('');
/** Sedang memuat. */
const loading = ref(true);
/** Payload tinjauan. */
const detail = ref(null);
/** Catatan keputusan per dokumen. */
const notes = ref({});
/** Catatan status penyedia. */
const statusNote = ref('');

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
  }
}

/** Lanjutkan, tolak, atau kembalikan status penyedia. */
async function setStatus(decision) {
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
  }
}

onMounted(load);
</script>

<template>
  <div class="module-vendor-compliance-edit vce">
    <AppPageAlert v-if="pageError" :message="pageError" />
    <p v-if="loading">Memuat tinjauan…</p>
    <template v-else-if="detail">
      <header class="vce-head">
        <div>
          <h1>{{ detail.vendor?.vendor_nama }}</h1>
          <p>Kelengkapan terverifikasi {{ detail.percent }}% · ambang {{ detail.activation_min }}%</p>
        </div>
      </header>
      <article v-for="row in detail.dokumen" :key="row.vendor_dokumen_id" class="vce-card">
        <header>
          <strong>{{ row.type_nama || row.vendor_dokumen_jenis }}</strong>
          <span>v{{ row.versi }} · {{ row.review_status }}</span>
        </header>
        <p v-if="row.vendor_dokumen_url"><a :href="row.vendor_dokumen_url" target="_blank" rel="noopener">Lihat berkas</a></p>
        <Textarea v-model="notes[row.vendor_dokumen_id]" rows="2" class="w-full" placeholder="Catatan (wajib untuk revisi dan tolak)" />
        <div class="vce-actions">
          <Button label="Setuju" size="small" @click="decide(row, 'approve')" />
          <Button label="Revisi" size="small" severity="warn" outlined @click="decide(row, 'revision')" />
          <Button label="Tolak" size="small" severity="danger" outlined @click="decide(row, 'reject')" />
        </div>
      </article>
      <footer class="vce-foot">
        <Textarea v-model="statusNote" rows="2" class="w-full" placeholder="Catatan status penyedia" />
        <div class="vce-actions">
          <Button label="Setujui langkah" @click="setStatus('setuju')" />
          <Button label="Kembalikan" severity="secondary" outlined @click="setStatus('kembali')" />
          <Button label="Tolak penyedia" severity="danger" outlined @click="setStatus('tolak')" />
        </div>
      </footer>
    </template>
  </div>
</template>
