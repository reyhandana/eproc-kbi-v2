<script setup>
/**
 * Dialog koreksi harga penawaran + TKDN (AppFormDialog).
 */
import { computed, ref, watch } from 'vue';
import InputNumber from 'primevue/inputnumber';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Harga/TKDN saat ini. */
  harga: { type: Number, default: null },
  tkdn: { type: Number, default: null },
  /** HPS paket untuk persen penawaran. */
  hps: { type: Number, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatRupiah } = useUtils();

/** Nilai form. */
const nilaiHarga = ref(null);
const nilaiTkdn = ref(null);

/** Isi ulang saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  nilaiHarga.value = props.harga;
  nilaiTkdn.value = props.tkdn;
});

/** Persen terhadap HPS (live). */
const persen = computed(() => (nilaiHarga.value != null && props.hps ? `${((nilaiHarga.value / props.hps) * 100).toFixed(2)}%` : ''));
/** Valid bila harga terisi. */
const valid = computed(() => nilaiHarga.value != null);
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-calculator', label: 'HPS', value: props.hps != null ? formatRupiah(props.hps) : '' },
  { icon: 'pi pi-tag', label: 'Harga penawaran', value: nilaiHarga.value != null ? formatRupiah(nilaiHarga.value) : '' },
  { icon: 'pi pi-percentage', label: '% dari HPS', value: persen.value },
  { icon: 'pi pi-flag', label: 'TKDN', value: nilaiTkdn.value != null ? `${nilaiTkdn.value}%` : '' },
]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-tag"
    title="Koreksi Harga Penawaran"
    badge="Panitia"
    subtitle="Perubahan tercatat di jejak audit"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Gunakan hanya untuk menyalin harga sesuai surat penawaran penyedia."
    width="min(52rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { harga: nilaiHarga, tkdn: nilaiTkdn })"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="sph-harga">Harga penawaran <span class="afd-req">*</span></label>
          <InputNumber v-model="nilaiHarga" input-id="sph-harga" mode="decimal" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sph-tkdn">TKDN (%)</label>
          <InputNumber v-model="nilaiTkdn" input-id="sph-tkdn" :min="0" :max="100" :max-fraction-digits="2" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
