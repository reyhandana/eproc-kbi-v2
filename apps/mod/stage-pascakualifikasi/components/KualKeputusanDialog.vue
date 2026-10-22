<script setup>
/**
 * Dialog keputusan satu penyedia (AppFormDialog): lolos / tidak lolos / batalkan, dengan saran dari skor.
 */
import { computed, ref, watch } from 'vue';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { HASIL, HASIL_OPTIONS, sarankanHasil } from './kualStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Baris peserta (hasil get → peserta[]). */
  row: { type: Object, default: null },
  /** Ambang lulus pengaturan ini. */
  grade: { type: Number, default: 70 },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Keputusan dan alasan. */
const hasil = ref('lolos');
const alasan = ref('');

/** Isi ulang tiap dialog dibuka: keputusan sebelumnya, atau saran dari skor. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const saran = sarankanHasil(props.row?.skor, props.grade);
    hasil.value = props.row?.hasil && props.row.hasil !== 'menunggu' ? props.row.hasil : saran === 'menunggu' ? 'lolos' : saran;
    alasan.value = props.row?.alasan ?? '';
  },
);

/** Saran dari skor. */
const saran = computed(() => sarankanHasil(props.row?.skor, props.grade));
/** Alasan wajib: tidak lolos, atau lolos tanpa skor yang mencapai ambang (selaras server). */
const butuhAlasan = computed(() => hasil.value === 'gugur' || (hasil.value === 'lolos' && (props.row?.skor == null || Number(props.row.skor) < props.grade)));
/** Valid bila alasan terpenuhi. */
const valid = computed(() => !butuhAlasan.value || alasan.value.trim() !== '');
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penyedia', value: props.row?.vendor_nama },
  { icon: 'pi pi-chart-bar', label: 'Skor', value: props.row?.skor != null ? String(Number(props.row.skor)) : 'Belum dinilai' },
  { icon: 'pi pi-percentage', label: 'Ambang lulus', value: String(props.grade) },
  { icon: 'pi pi-flag', label: 'Keputusan', value: HASIL_OPTIONS.find((o) => o.value === hasil.value)?.label },
]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-check-square"
    title="Keputusan Kualifikasi"
    badge="Panitia"
    :subtitle="row?.vendor_nama || ''"
    save-label="Simpan Keputusan"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Penyedia diberi tahu hasil keputusan ini."
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { vendor_id: row.vendor_id, hasil, alasan })"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-lightbulb"></i></span>
        <div><h3 class="afd-section-title">Dasar keputusan</h3><p class="afd-section-hint">Skor dibandingkan dengan ambang lulus.</p></div>
      </div>
      <dl class="pl-d-dl">
        <dt>Skor</dt><dd>{{ row?.skor != null ? Number(row.skor) : 'Belum dinilai' }}</dd>
        <dt>Ambang lulus</dt><dd>{{ grade }}</dd>
        <dt>Saran sistem</dt><dd>{{ HASIL[saran].label }}</dd>
      </dl>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-shield"></i></span>
        <div><h3 class="afd-section-title">Keputusan</h3><p class="afd-section-hint">Tetapkan lolos atau tidak lolos.</p></div>
      </div>
      <div class="afd-field">
        <label for="kq-hasil">Keputusan</label>
        <Select v-model="hasil" input-id="kq-hasil" :options="HASIL_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label for="kq-alasan">Alasan <span v-if="butuhAlasan" class="afd-req">*</span></label>
        <Textarea id="kq-alasan" v-model="alasan" rows="4" size="small" class="w-full" />
        <small v-if="butuhAlasan && hasil === 'lolos'" class="afd-hint">Skor belum mencapai ambang lulus: jelaskan dasar pengecualian.</small>
      </div>
    </section>
  </AppFormDialog>
</template>
