<script setup>
/**
 * Panel tahap Masa Sanggah: sanggahan masuk per status dan syarat penutupan (semua sanggahan diputuskan).
 * Data & aturan dari server (`stages/masa_sanggah.ts`); pencatatan & putusan di modul `stage-masa-sanggah`.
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

/** Teks hero menurut jumlah sanggahan terbuka. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: 'Masa sanggah selesai', desc: 'Semua sanggahan sudah diputuskan. Ringkasan di bawah.' };
  if (status !== 'ongoing') return null;
  const masuk = Number(ringkas?.kpi?.[0]?.value || 0);
  const buka = Number(ringkas?.kpi?.[1]?.value || 0);
  if (!masuk) return { title: 'Masa sanggah berjalan', desc: 'Belum ada sanggahan. Tutup tahap setelah masa sanggah berakhir.' };
  if (buka) return { title: `${buka} sanggahan perlu diputuskan`, desc: 'Tinjau dan putuskan setiap sanggahan sebelum menutup tahap.' };
  return { title: 'Semua sanggahan diputuskan', desc: 'Anda dapat menutup tahap ini.' };
}

/** Aksi jalan pintas ke modul masa sanggah. */
const actions = [
  { label: 'Kelola Sanggahan', icon: 'pi pi-megaphone', moduleId: 'stage-masa-sanggah', name: 'Masa Sanggah', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
