<script setup>
/**
 * Panel tahap Penetapan Pemenang: peringkat evaluasi, rekomendasi, dan status persetujuan penetapan.
 * Data & aturan dari server (`stages/penetapan_pemenang.ts`); rekomendasi & penetapan dikerjakan di modul `penetapan`.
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

/** Teks hero menurut status penetapan. */
function describe({ ringkas, status }) {
  const st = String(ringkas?.kpi?.[0]?.value || '');
  if (status === 'closed') return { title: 'Pemenang ditetapkan', desc: 'Penetapan sudah final. Ringkasan di bawah.' };
  if (status !== 'ongoing') return null;
  if (st === 'Ditetapkan') return { title: 'Pemenang sudah ditetapkan', desc: 'Tutup tahap untuk melanjutkan ke masa sanggah atau kontrak.' };
  if (st === 'Menunggu persetujuan') return { title: 'Menunggu persetujuan', desc: 'Penetapan sedang diproses pada alur persetujuan.' };
  if (st === 'Direkomendasikan') return { title: 'Pemenang direkomendasikan', desc: 'Tetapkan pemenang agar persetujuan dapat berjalan.' };
  return { title: 'Menunggu rekomendasi', desc: 'Pilih pemenang dari peringkat hasil evaluasi.' };
}

/** Aksi jalan pintas ke modul penetapan (menerima paket_id). */
const actions = [
  { label: 'Kelola Penetapan', icon: 'pi pi-trophy', moduleId: 'penetapan', name: 'Penetapan Pemenang', primary: true },
];
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
