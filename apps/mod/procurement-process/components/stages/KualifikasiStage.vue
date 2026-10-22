<script setup>
/**
 * Panel tahap Prakualifikasi / Pascakualifikasi (satu komponen, dibedakan oleh kode tahap): hasil per penyedia
 * dan syarat penutupan. Data & aturan dari server (`stages/kualifikasi.ts`); kerja detail di modul kualifikasi terkait.
 */
import { computed } from 'vue';
import StagePanel from '../StagePanel.vue';

const props = defineProps({
  /** Tahap aktif dari proses_get. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Seluruh tahap paket. */
  tahapList: { type: Array, default: () => [] },
});
const emit = defineEmits(['changed']);

/** Tahap ini pascakualifikasi (selain itu prakualifikasi). */
const isPasca = computed(() => String(props.tahap?.tahap_kode || '').toLowerCase() === 'pascakualifikasi');
/** Nama jenis kualifikasi untuk teks. */
const jenis = computed(() => (isPasca.value ? 'pascakualifikasi' : 'prakualifikasi'));

/** Teks hero menurut kemajuan keputusan. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: `${jenis.value} selesai`, desc: 'Keputusan setiap penyedia tercatat di bawah.' };
  if (status !== 'ongoing') return null;
  const st = String(ringkas?.kpi?.[0]?.value || '');
  if (st === 'Belum diatur') return { title: 'Penilaian belum diatur', desc: `Atur passing grade dan jadwal ${jenis.value}, lalu mulai penilaian.` };
  const [putus, total] = String(ringkas?.kpi?.[2]?.value || '0/0').split('/');
  if (Number(total) > 0 && putus === total) return { title: 'Semua penyedia sudah diputuskan', desc: 'Tandai penilaian selesai bila perlu, lalu tutup tahap.' };
  return { title: 'Penilaian berjalan', desc: 'Nilai dokumen kualifikasi dan putuskan lolos / tidak lolos setiap penyedia.' };
}

/** Aksi jalan pintas ke modul kualifikasi sesuai jenis. */
const actions = computed(() => [
  {
    label: `Kelola ${isPasca.value ? 'Pascakualifikasi' : 'Prakualifikasi'}`,
    icon: 'pi pi-verified',
    moduleId: isPasca.value ? 'stage-pascakualifikasi' : 'stage-prakualifikasi',
    name: isPasca.value ? 'Pascakualifikasi' : 'Prakualifikasi',
    primary: true,
  },
]);
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
