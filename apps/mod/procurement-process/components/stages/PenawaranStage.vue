<script setup>
/**
 * Panel tahap Pemasukan Penawaran: corong penawaran (masuk → sampul → diperiksa → lengkap) dan syarat penutupan.
 * Data & aturan dari server (`stages/penawaran_harga.ts`); kerja detail di modul `stage-pemasukan-penawaran`.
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

/** Teks hero menurut kemajuan penerimaan penawaran. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: 'Pemasukan penawaran selesai', desc: 'Penawaran sudah diperiksa. Ringkasan hasil ada di bawah.' };
  if (status !== 'ongoing') return null;
  const kpi = ringkas?.kpi || [];
  const masuk = String(kpi[0]?.value || '0').split('/')[0];
  if (masuk === '0') return { title: 'Menunggu penawaran', desc: 'Belum ada penyedia yang mengirim penawaran. Pantau ronde penawaran.' };
  if (String(kpi[1]?.value || '').includes('tersegel')) return { title: 'Penawaran masuk — sampul tersegel', desc: 'Buka sampul setelah ronde ditutup, lalu periksa kelengkapan setiap penawaran.' };
  return { title: 'Pemeriksaan penawaran', desc: 'Putuskan kelengkapan setiap penawaran, lalu tutup tahap.' };
}

/** Aksi jalan pintas ke modul pemasukan penawaran. */
const actions = [
  { label: 'Kelola Penawaran', icon: 'pi pi-inbox', moduleId: 'stage-pemasukan-penawaran', name: 'Pemasukan Penawaran', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
