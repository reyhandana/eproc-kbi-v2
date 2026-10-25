<script setup>
/**
 * Area kerja satu tahap sisi penyedia: header + panel ringkas + navigasi sebelumnya/berikutnya.
 * Tanpa menu kelola tahap (buka/tutup/skip) — hanya panitia.
 */
import { computed } from 'vue';
import Button from 'primevue/button';
import { useModulesStore } from '@/stores/modules';
import { useStageAanwijzingProcess } from '@/composables/useStageAanwijzingProcess';
import { useStageBeautyContestProcess } from '@/composables/useStageBeautyContestProcess';
import AanwijzingVendorStage from './stages/AanwijzingVendorStage.vue';
import BeautyContestVendorStage from './stages/BeautyContestVendorStage.vue';
import BiddingVendorStage from './stages/BiddingVendorStage.vue';
import MasaSanggahVendorStage from './stages/MasaSanggahVendorStage.vue';
import GenericVendorStage from './stages/GenericVendorStage.vue';

const props = defineProps({
  /** Tahap terpilih. */
  tahap: { type: Object, default: null },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Nomor urut 1-based. */
  posisi: { type: Number, default: 0 },
  /** Total tahap. */
  total: { type: Number, default: 0 },
  /** Ada tahap sebelum / sesudah. */
  hasPrev: { type: Boolean, default: false },
  hasNext: { type: Boolean, default: false },
});

const emit = defineEmits(['prev', 'next']);

const MODULE_ID = 'procurement-process-vendor';

const modulesStore = useModulesStore();
const { openStageAanwijzingProcess } = useStageAanwijzingProcess(MODULE_ID);
const { openStageBeautyContestProcess } = useStageBeautyContestProcess(MODULE_ID);

/** Kode tahap aktif. */
const kode = computed(() => String(props.tahap?.tahap_kode ?? '').toLowerCase());

/** Komponen panel menurut kode. */
const panelComp = computed(() => {
  switch (kode.value) {
    case 'aanwijzing':
      return AanwijzingVendorStage;
    case 'beauty_contest':
      return BeautyContestVendorStage;
    case 'penawaran_harga':
      return BiddingVendorStage;
    case 'masa_sanggah':
      return MasaSanggahVendorStage;
    default:
      return GenericVendorStage;
  }
});

/** Buka modul kerja sesuai peta / payload tahap. */
function openKerja() {
  const t = props.tahap;
  const p = props.paket;
  if (!t?.can_act || !t.module_kerja) return;
  const row = {
    paket_id: p?.paket_id,
    paket_tahap_id: t.paket_tahap_id,
    paket_kode: p?.paket_kode,
    paket_judul: p?.paket_judul,
    beauty_contest_sesi_id: t.beauty_contest_sesi_id,
  };

  if (kode.value === 'aanwijzing') {
    openStageAanwijzingProcess(row);
    return;
  }
  if (kode.value === 'beauty_contest' && t.beauty_contest_sesi_id) {
    openStageBeautyContestProcess(row);
    return;
  }

  void modulesStore.openModule(
    {
      module_id: t.module_kerja,
      name: t.module_kerja_nama || t.module_kerja,
      icon: t.module_kerja_icon || 'pi pi-external-link',
    },
    false,
    {
      paket_id: p?.paket_id,
      paket_tahap_id: t.paket_tahap_id,
      paket_kode: p?.paket_kode,
      paket_judul: p?.paket_judul,
      from_module_id: MODULE_ID,
    },
    true,
  );
}
</script>

<template>
  <section v-if="tahap" class="pp-card ppv-workspace">
    <header class="ppv-ws-head">
      <div class="min-w-0">
        <p class="ppv-ws-pos">Tahap {{ posisi }} dari {{ total }}</p>
        <h2 class="ppv-ws-title">{{ tahap.tahap_nama }}</h2>
      </div>
      <div class="ppv-ws-nav">
        <Button
          icon="pi pi-chevron-left"
          severity="secondary"
          outlined
          size="small"
          :disabled="!hasPrev"
          aria-label="Tahap sebelumnya"
          @click="emit('prev')"
        />
        <Button
          icon="pi pi-chevron-right"
          severity="secondary"
          outlined
          size="small"
          :disabled="!hasNext"
          aria-label="Tahap berikutnya"
          @click="emit('next')"
        />
      </div>
    </header>
    <component :is="panelComp" :tahap="tahap" :paket="paket" @open-kerja="openKerja" />
  </section>
  <section v-else class="pp-card ppv-workspace">
    <p class="ppv-empty">Pilih tahap pada timeline di atas.</p>
  </section>
</template>
