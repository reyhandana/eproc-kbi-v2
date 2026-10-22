<script setup>
/**
 * Ringkasan peserta / kehadiran di ruang E-Aanwijzing.
 */
import { computed } from 'vue';

const props = defineProps({
  /** Baris hadir dari aanwijzing_get. */
  items: { type: Array, default: () => [] },
  /** Peserta online: `{ user_id, nama, tipe, vendor_id }`. */
  online: { type: Array, default: () => [] },
  /** Tampilkan status online (hanya ruang E-Aanwijzing). */
  tampilOnline: { type: Boolean, default: true },
});

/** Id penyedia yang sedang online. */
const onlineVendorIds = computed(() => new Set(props.online.filter((o) => o.tipe === 'vendor').map((o) => String(o.vendor_id))));
/** Panitia yang sedang online. */
const onlinePanitia = computed(() => props.online.filter((o) => o.tipe === 'panitia'));

/** Penyedia ini sedang online. */
function vendorOnline(p) {
  return onlineVendorIds.value.has(String(p.vendor_id));
}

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
      <span class="sap-muted">{{ items.length }} penyedia<template v-if="tampilOnline"> · <span class="sap-online-count">{{ online.length }} online</span></template></span>
    </header>
    <p v-if="tampilOnline && onlinePanitia.length" class="sap-online-panitia">
      <span class="sap-dot sap-dot--on" aria-hidden="true"></span>
      Panitia online: {{ onlinePanitia.map((o) => o.nama).join(', ') }}
    </p>
    <ul v-if="items.length" class="sap-peserta-list">
      <li v-for="p in items" :key="p.vendor_id">
        <strong class="sap-peserta-nama">
          <span v-if="tampilOnline" class="sap-dot" :class="vendorOnline(p) ? 'sap-dot--on' : 'sap-dot--off'" :title="vendorOnline(p) ? 'Online' : 'Offline'" role="img" :aria-label="vendorOnline(p) ? 'Online' : 'Offline'"></span>
          {{ p.vendor_nama || '—' }}
        </strong>
        <span class="sap-pill">{{ statusLabel(p.status) }}</span>
      </li>
    </ul>
    <p v-else class="sap-empty">Belum ada peserta terdaftar pada paket ini.</p>
  </section>
</template>
