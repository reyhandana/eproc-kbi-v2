<script setup>
/**
 * Panel tahap Reverse Auction: status lelang, peringkat penawaran, penghematan, dan syarat penutupan.
 * Data & aturan dari server (`stages/reverse_auction.ts`); konfigurasi & pelaksanaan lelang di modul `stage-reverse-auction`.
 */
import StagePanel from '../StagePanel.vue';

defineProps({
  /** Tahap aktif dari proses_get. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket. */
  tahapList: { type: Array, default: () => [] },
});
const emit = defineEmits(['changed']);

/** Teks hero menurut status lelang. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: 'Lelang selesai', desc: 'Lelang sudah ditutup. Peringkat penawaran tercatat di bawah.' };
  if (status !== 'ongoing') return null;
  const st = String(ringkas?.kpi?.[0]?.value || '');
  if (st === 'Belum diatur') return { title: 'Lelang belum dikonfigurasi', desc: 'Atur harga pembuka, durasi, dan aturan penurunan harga, lalu mulai lelang.' };
  if (st === 'Selesai') return { title: 'Lelang selesai', desc: 'Periksa peringkat penawaran, lalu tutup tahap.' };
  if (st === 'Berlangsung') return { title: 'Lelang sedang berlangsung', desc: 'Pantau penawaran masuk secara langsung.' };
  return { title: 'Lelang terjadwal', desc: 'Mulai lelang pada waktu yang ditentukan.' };
}

/** Aksi jalan pintas ke modul reverse auction. */
const actions = [
  { label: 'Kelola Lelang', icon: 'pi pi-chart-line', moduleId: 'stage-reverse-auction', name: 'Reverse Auction', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
