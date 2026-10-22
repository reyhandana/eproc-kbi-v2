<script setup>
/**
 * Panel tahap Klarifikasi & Negosiasi: hasil per penyedia, berita acara, dan syarat penutupan.
 * Data & aturan dari server (`stages/klarifikasi_negosiasi.ts`); kerja detail di modul `stage-negosiasi`.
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

/** Teks hero menurut kemajuan negosiasi. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: 'Negosiasi selesai', desc: 'Hasil negosiasi sudah final. Ringkasan ada di bawah.' };
  if (status !== 'ongoing') return null;
  const peserta = Number(ringkas?.kpi?.[0]?.value || 0);
  if (!peserta) return { title: 'Belum ada peserta', desc: 'Peserta negosiasi berasal dari hasil evaluasi teknis.' };
  const [final] = String(ringkas?.kpi?.[1]?.value || '0/0').split('/');
  if (Number(final) < peserta) return { title: 'Negosiasi berjalan', desc: 'Tetapkan kehadiran dan hasil setiap penyedia, lalu ajukan berita acara.' };
  return { title: 'Hasil negosiasi lengkap', desc: 'Pastikan berita acara diajukan, lalu tutup tahap.' };
}

/** Aksi jalan pintas ke modul negosiasi. */
const actions = [
  { label: 'Kelola Negosiasi', icon: 'pi pi-comments', moduleId: 'stage-negosiasi', name: 'Klarifikasi & Negosiasi', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
