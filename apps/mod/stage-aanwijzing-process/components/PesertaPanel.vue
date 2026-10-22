<script setup>
/**
 * Ringkasan peserta / kehadiran di ruang E-Aanwijzing.
 */
defineProps({
  /** Baris hadir dari aanwijzing_get. */
  items: { type: Array, default: () => [] },
});

/** Label status presensi. */
function statusLabel(s) {
  const m = { menunggu: 'Menunggu', hadir: 'Hadir', tidak_hadir: 'Tidak hadir', ditolak: 'Ditolak' };
  return m[String(s || '')] || (s ? String(s) : 'Belum absen');
}
</script>

<template>
  <section class="sap-panel">
    <header class="sap-panel-head">
      <h3><i class="pi pi-users" aria-hidden="true"></i> Peserta</h3>
      <span class="sap-muted">{{ items.length }} penyedia</span>
    </header>
    <ul v-if="items.length" class="sap-peserta-list">
      <li v-for="p in items" :key="p.vendor_id">
        <strong>{{ p.vendor_nama || '—' }}</strong>
        <span class="sap-pill">{{ statusLabel(p.status) }}</span>
      </li>
    </ul>
    <p v-else class="sap-empty">Belum ada peserta terdaftar pada paket ini.</p>
  </section>
</template>
