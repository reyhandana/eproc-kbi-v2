<script setup>
/**
 * Panel satu tahap untuk penyedia: kepala tahap + komponen sesuai `ui_component` (registry UI tahap).
 */
import { computed } from 'vue';
import { useUtils } from '@/composables/useUtils';
import RefStatusTag from './RefStatusTag.vue';
import AanwijzingVendorPanel from './stages/AanwijzingVendorPanel.vue';
import BeautyContestVendorPanel from './stages/BeautyContestVendorPanel.vue';
import SanggahVendorPanel from './stages/SanggahVendorPanel.vue';
import SphVendorPanel from './stages/SphVendorPanel.vue';
import StatusVendorPanel from './stages/StatusVendorPanel.vue';
import { TAHAP_STATUS } from './stages/statusTone.js';

const props = defineProps({
  /** ID modul = folder / RBAC / dispatcher. */
  moduleId: { type: String, required: true },
  /** Baris tahap dari tahap.list. */
  tahap: { type: Object, required: true },
});
const emit = defineEmits(['changed']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();

/** Peta nama komponen → komponen. */
const PANELS = {
  AanwijzingVendorPanel,
  BeautyContestVendorPanel,
  SphVendorPanel,
  SanggahVendorPanel,
  StatusVendorPanel,
};

/** Komponen aktif menurut `ui_component`. */
const panel = computed(() => PANELS[props.tahap.ui_component] ?? StatusVendorPanel);
/** Pil status tahap. */
const status = computed(() => TAHAP_STATUS[props.tahap.status] || null);
/** Jadwal rencana tahap. */
const jadwal = computed(() => {
  const a = props.tahap.mulai ? formatDate(props.tahap.mulai, 'DM3Y') : '';
  const b = props.tahap.selesai ? formatDate(props.tahap.selesai, 'DM3Y') : '';
  return a || b ? `${a || '…'} – ${b || '…'}` : '';
});
</script>

<template>
  <section class="pl-d-card pp-section" :aria-label="`Tahap ${tahap.nama}`">
    <div class="pp-footer">
      <h2 class="pl-d-card-title" style="margin: 0"><i class="pi pi-sitemap" aria-hidden="true"></i>{{ tahap.nama }}</h2>
      <div>
        <RefStatusTag v-if="status" v-bind="status" />
        <span v-if="jadwal" class="pp-sisa">Jadwal rencana: {{ jadwal }}</span>
      </div>
    </div>
    <component :is="panel" :key="tahap.paket_tahap_id" :module-id="moduleId" :paket-tahap-id="tahap.paket_tahap_id" :kode="tahap.kode" @changed="emit('changed')" />
  </section>
</template>
