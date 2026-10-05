<script setup>
/**
 * Dialog verifikasi kehadiran oleh panitia: tinjau data penyedia lalu tetapkan status + alasan.
 */
import { computed, ref, watch } from 'vue';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import { VERIFIKASI_OPTIONS } from './aanwijzingStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Baris peserta (hasil aanwijzing get → hadir[]). */
  row: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();

/** Status hasil verifikasi. */
const status = ref('hadir');
/** Alasan verifikasi. */
const alasan = ref('');

/** Isi ulang saat dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    status.value = ['hadir', 'tidak_hadir', 'ditolak'].includes(props.row?.status) ? props.row.status : 'hadir';
    alasan.value = props.row?.alasan ?? '';
  },
);

/** Alasan wajib untuk tolak / tidak hadir. */
const needAlasan = computed(() => status.value !== 'hadir');
/** Valid bila alasan terpenuhi. */
const valid = computed(() => !needAlasan.value || alasan.value.trim() !== '');
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penyedia', value: props.row?.vendor_nama },
  { icon: 'pi pi-clock', label: 'Dikirim', value: props.row?.waktu ? formatDate(props.row.waktu, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-flag', label: 'Hasil', value: VERIFIKASI_OPTIONS.find((o) => o.value === status.value)?.label },
]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-user-check"
    title="Verifikasi Kehadiran"
    badge="Panitia"
    :subtitle="row?.vendor_nama || 'Tinjau kehadiran penyedia'"
    save-label="Simpan Verifikasi"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Penyedia diberi tahu hasil verifikasi ini."
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { status, alasan })"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-clipboard"></i></span>
        <div><h3 class="afd-section-title">Data kehadiran</h3><p class="afd-section-hint">Yang dikirim penyedia.</p></div>
      </div>
      <dl class="pl-d-dl">
        <dt>Keterangan</dt><dd>{{ row?.keterangan || '—' }}</dd>
        <dt>Bukti</dt><dd><a v-if="row?.bukti_url" :href="row.bukti_url" target="_blank" rel="noopener">Lihat bukti</a><template v-else>Tidak ada</template></dd>
      </dl>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-shield"></i></span>
        <div><h3 class="afd-section-title">Hasil verifikasi</h3><p class="afd-section-hint">Tetapkan status dan alasan bila perlu.</p></div>
      </div>
      <div class="afd-field">
        <label for="vf-status">Status</label>
        <Select v-model="status" input-id="vf-status" :options="VERIFIKASI_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label for="vf-alasan">Alasan <span v-if="needAlasan" class="afd-req">*</span></label>
        <Textarea id="vf-alasan" v-model="alasan" rows="3" size="small" class="w-full" />
      </div>
    </section>
  </AppFormDialog>
</template>
