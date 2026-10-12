<script setup>
/**
 * Dialog ajukan sanggah (AppFormDialog): alasan.
 */
import { computed, ref, watch } from 'vue';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Alasan sanggah. */
const alasan = ref('');

/** Reset saat dibuka. */
watch(() => props.visible, (v) => {
  if (v) alasan.value = '';
});

/** Valid bila alasan terisi. */
const valid = computed(() => alasan.value.trim() !== '');
/** Ringkasan kanan. */
const summary = computed(() => [{ icon: 'pi pi-comment', label: 'Alasan', value: alasan.value.slice(0, 80) }]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-megaphone"
    title="Ajukan Sanggah"
    badge="Sanggah"
    subtitle="Sampaikan keberatan Anda atas hasil pengadaan"
    save-label="Ajukan"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    width="min(48rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', { alasan })"
  >
    <section class="afd-section">
      <div class="afd-field">
        <label for="sg-alasan">Alasan sanggah <span class="afd-req">*</span></label>
        <Textarea id="sg-alasan" v-model="alasan" rows="6" maxlength="4000" size="small" class="w-full" />
        <small class="afd-hint">{{ alasan.length }}/4000 · Setelah diajukan, Anda dapat menambahkan dokumen pendukung.</small>
      </div>
    </section>
  </AppFormDialog>
</template>
