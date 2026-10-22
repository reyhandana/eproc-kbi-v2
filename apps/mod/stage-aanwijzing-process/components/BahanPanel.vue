<script setup>
/**
 * Daftar bahan (materi) aanwijzing untuk ruang proses.
 */
defineProps({
  /** Baris bahan: { aanwijzing_berkas_id, nama, url }. */
  items: { type: Array, default: () => [] },
});
</script>

<template>
  <section class="sap-panel">
    <header class="sap-panel-head">
      <h3><i class="pi pi-folder-open" aria-hidden="true"></i> Bahan</h3>
      <span class="sap-muted">{{ items.length }} berkas</span>
    </header>
    <ul v-if="items.length" class="sap-bahan-list">
      <li v-for="b in items" :key="b.aanwijzing_berkas_id">
        <a v-if="b.url" :href="b.url" target="_blank" rel="noopener">{{ b.nama }}</a>
        <span v-else>{{ b.nama }}</span>
        <i class="pi pi-external-link sap-muted" aria-hidden="true"></i>
      </li>
    </ul>
    <p v-else class="sap-empty">Belum ada bahan. Unggah dari Setup Aanwijzing.</p>
  </section>
</template>
