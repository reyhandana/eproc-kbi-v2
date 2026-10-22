<script setup>
/**
 * Panel tahap Evaluasi Teknis: kemajuan pengisian nilai, skor & peringkat penyedia, finalisasi penilaian.
 * Data & aturan dari server (`stages/evaluasi_teknis.ts`); kerja detail di modul `stage-evaluasi-teknis`.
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

/** Teks hero menurut status penilaian. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: 'Evaluasi teknis selesai', desc: 'Penilaian sudah final. Peringkat teknis tercatat di bawah.' };
  if (status !== 'ongoing') return null;
  const st = String(ringkas?.kpi?.[0]?.value || '');
  if (st === 'Final') return { title: 'Penilaian final', desc: 'Peringkat teknis sudah tercatat. Tutup tahap untuk melanjutkan.' };
  if (st === 'Draf') return { title: 'Penilaian berjalan', desc: 'Lengkapi nilai setiap penyedia, lalu finalisasi penilaian.' };
  return { title: 'Penilaian belum dimulai', desc: 'Susun parameter penilaian lalu isi nilai setiap penyedia.' };
}

/** Aksi jalan pintas ke modul evaluasi teknis. */
const actions = [
  { label: 'Buka Penilaian Teknis', icon: 'pi pi-list-check', moduleId: 'stage-evaluasi-teknis', name: 'Evaluasi Teknis', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
