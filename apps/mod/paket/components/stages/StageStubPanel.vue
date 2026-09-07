<script setup>
/** Panel placeholder tahap — isi nyata di plan 10–14. */
defineProps({
  /** Baris paket_tahap terpilih. */
  tahap: { type: Object, default: null },
  /** Ringkasan dari stage.summary (opsional). */
  summary: { type: Object, default: null },
});
</script>

<template>
  <div class="ep-stage-stub">
    <p class="ep-stage-stub-title">
      {{ tahap?.stage_name || tahap?.tahap_nama || 'Tahap' }}
    </p>
    <p class="ep-stage-stub-meta">
      Kode: <code>{{ tahap?.tahap_kode || '—' }}</code>
      · Status: {{ tahap?.paket_tahap_status || '—' }}
    </p>
    <p class="ep-stage-stub-note">
      Panel stub MVP. Implementasi isi tahap (aanwijzing, bidding, evaluasi, …) akan ditambahkan pada plan berikutnya.
    </p>
    <pre v-if="summary" class="ep-stage-stub-summary">{{ JSON.stringify(summary, null, 2) }}</pre>
  </div>
</template>
