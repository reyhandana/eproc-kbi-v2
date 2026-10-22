<script setup>
/**
 * Panel tahap Beauty Contest: sesi, kehadiran terverifikasi, skor penyedia, dan syarat penutupan.
 * Data & aturan dari server (`stages/beauty_contest.ts`); kerja detail di modul `stage-beauty-contest`.
 */
import { useUtils } from '@/composables/useUtils';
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

// Formatter tanggal.
const { formatDate } = useUtils();

/** Teks hero menurut status sesi. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: 'Beauty contest selesai', desc: 'Sesi sudah ditutup. Skor dan kehadiran tercatat di bawah.' };
  if (status !== 'ongoing') return null;
  const sesi = ringkas?.sesi;
  if (!sesi) return { title: 'Sesi belum dijadwalkan', desc: 'Jadwalkan sesi beauty contest, lalu undang penyedia untuk presentasi.' };
  const jam = sesi.mulai ? formatDate(sesi.mulai, 'DM3Y_JAM') : 'jadwal belum diisi';
  if (sesi.status === 'selesai') return { title: 'Sesi selesai', desc: 'Pastikan semua skor terisi, lalu tutup tahap.' };
  if (sesi.status === 'berlangsung') return { title: 'Sesi sedang berlangsung', desc: 'Verifikasi kehadiran dan isi skor setiap penyedia.' };
  return { title: 'Sesi terjadwal', desc: `Dijadwalkan ${jam}. Verifikasi kehadiran saat sesi dimulai.` };
}

/** Aksi jalan pintas ke modul beauty contest. */
const actions = [
  { label: 'Kelola Sesi & Skor', icon: 'pi pi-users', moduleId: 'stage-beauty-contest', name: 'Beauty Contest', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
