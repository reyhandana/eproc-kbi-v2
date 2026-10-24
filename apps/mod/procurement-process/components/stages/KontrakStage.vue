<script setup>
/**
 * Panel tahap PO/SPK dan Kontrak (satu komponen, dua mode menurut kode tahap): kontrak pemenang, PO/SPK,
 * penandatanganan. Data & aturan dari server (`stages/po_spk_kontrak.ts`); kerja detail di modul `kontrak`.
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

/** Mode tahap: po_spk atau kontrak. */
const isPo = computed(() => String(props.tahap?.tahap_kode || '').toLowerCase() === 'po_spk');

/** Teks hero menurut mode dan kemajuan. */
function describe({ ringkas, status }) {
  if (status === 'closed') return { title: isPo.value ? 'PO/SPK diterbitkan' : 'Kontrak resmi', desc: 'Tahap selesai. Ringkasan di bawah.' };
  if (status !== 'ongoing') return null;
  const belumKontrak = String(ringkas?.kpi?.[0]?.hint || '').includes('belum dibuat');
  if (belumKontrak) return { title: 'Kontrak belum dibuat', desc: 'Buat draf kontrak untuk penyedia pemenang di modul kontrak.' };
  return isPo.value
    ? { title: 'Siapkan PO/SPK', desc: 'Isi nominal, ruang lingkup, dan termin, lalu terbitkan PO/SPK.' }
    : { title: 'Finalisasi kontrak', desc: 'Lengkapi dokumen dan tandatangani kontrak (atau tutup untuk SPK sederhana).' };
}

/** Aksi jalan pintas ke modul kontrak. */
const actions = computed(() => [
  { label: isPo.value ? 'Kelola PO/SPK' : 'Kelola Kontrak', icon: 'pi pi-file-edit', moduleId: 'contract-closure', name: 'Penutupan Kontrak', primary: true },
]);
</script>

<template>
  <StagePanel :tahap="tahap" :paket="paket" :tahap-list="tahapList" :describe="describe" :actions="actions" @changed="emit('changed')" />
</template>
