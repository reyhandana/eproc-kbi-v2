<script setup>
/**
 * Dialog finalisasi butir tanya-jawab: ringkas pertanyaan & jawaban final untuk berita acara.
 */
import { computed, ref, watch } from 'vue';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Butir forum yang difinalisasi. */
  item: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Teks final. */
const pertanyaan = ref('');
const jawaban = ref('');

/** Isi ulang saat dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v || !props.item) return;
    pertanyaan.value = props.item.aanwijzing_final_pertanyaan || props.item.aanwijzing_pertanyaan || '';
    jawaban.value = props.item.aanwijzing_final_jawaban || props.item.aanwijzing_jawaban || '';
  },
);

/** Jawaban final wajib. */
const valid = computed(() => jawaban.value.trim() !== '');
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-building', label: 'Penanya', value: props.item?.vendor_nama },
  { icon: 'pi pi-comment', label: 'Jawaban', value: jawaban.value ? 'Terisi' : '' },
]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-check-square"
    title="Finalisasi Tanya Jawab"
    badge="Berita Acara"
    subtitle="Redaksi akhir yang dilihat semua peserta"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Butir final tampil di tab Finalisasi dan dapat dilihat penyedia."
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { final_pertanyaan: pertanyaan, final_jawaban: jawaban })"
  >
    <section class="afd-section">
      <div class="afd-field">
        <label for="fn-q">Pertanyaan final</label>
        <Textarea id="fn-q" v-model="pertanyaan" rows="3" size="small" class="w-full" />
      </div>
      <div class="afd-field">
        <label for="fn-a">Jawaban final <span class="afd-req">*</span></label>
        <Textarea id="fn-a" v-model="jawaban" rows="4" size="small" class="w-full" />
      </div>
    </section>
  </AppFormDialog>
</template>
