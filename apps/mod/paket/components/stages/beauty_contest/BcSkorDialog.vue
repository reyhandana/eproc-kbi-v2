<script setup>
/**
 * Dialog penilaian penyedia pada beauty contest: skor opsional, slot presentasi, catatan.
 */
import { computed, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Baris peserta (detail sesi → peserta[]). */
  row: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();

/** Skor, slot presentasi, catatan. */
const skor = ref(null);
const jadwal = ref(null);
const catatan = ref('');

/** Isi ulang saat dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    skor.value = props.row?.skor != null ? Number(props.row.skor) : null;
    jadwal.value = props.row?.jadwal ? new Date(props.row.jadwal) : null;
    catatan.value = props.row?.catatan ?? '';
  },
);

/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penyedia', value: props.row?.vendor_nama },
  { icon: 'pi pi-star', label: 'Skor', value: skor.value != null ? String(skor.value) : '' },
  { icon: 'pi pi-clock', label: 'Slot presentasi', value: jadwal.value ? formatDate(jadwal.value, 'HARI_DMY_JAM') : '' },
]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-star"
    title="Penilaian Penyedia"
    badge="Panitia"
    :subtitle="row?.vendor_nama || 'Skor dan catatan presentasi'"
    save-label="Simpan Penilaian"
    :saving="saving"
    :error="error"
    :summary-rows="summary"
    info="Skor bersifat opsional dan hanya dilihat panitia."
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { skor, jadwal: jadwal ? jadwal.toISOString() : '', catatan })"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="bs-skor">Skor</label>
          <InputNumber v-model="skor" input-id="bs-skor" :min="0" :max-fraction-digits="2" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="bs-jadwal">Slot presentasi</label>
          <DatePicker v-model="jadwal" input-id="bs-jadwal" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="bs-cat">Catatan</label>
          <Textarea id="bs-cat" v-model="catatan" rows="3" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
