<script setup>
/**
 * Dialog alasan (AppFormDialog) untuk verifikasi dokumen ditolak, revisi, atau penolakan penawaran.
 */
import { computed, ref, watch } from 'vue';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Judul + subjudul + label tombol simpan. */
  title: { type: String, default: 'Alasan' },
  subtitle: { type: String, default: '' },
  saveLabel: { type: String, default: 'Simpan' },
  /** Alasan wajib diisi. */
  required: { type: Boolean, default: true },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Isi alasan. */
const alasan = ref('');

/** Kosongkan saat dibuka. */
watch(() => props.visible, (v) => { if (v) alasan.value = ''; });

/** Valid bila alasan terpenuhi. */
const valid = computed(() => !props.required || alasan.value.trim() !== '');
/** Ringkasan kanan. */
const summary = computed(() => [{ icon: 'pi pi-comment', label: 'Alasan', value: alasan.value ? 'Terisi' : '' }]);
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-comment"
    :title="title"
    badge="Pemeriksaan"
    :subtitle="subtitle"
    :save-label="saveLabel"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    info="Penyedia diberi tahu alasan ini."
    width="min(48rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="emit('save', alasan)"
  >
    <section class="afd-section">
      <div class="afd-field">
        <label for="sph-alasan">Alasan <span v-if="required" class="afd-req">*</span></label>
        <Textarea id="sph-alasan" v-model="alasan" rows="5" size="small" class="w-full" />
      </div>
    </section>
  </AppFormDialog>
</template>
