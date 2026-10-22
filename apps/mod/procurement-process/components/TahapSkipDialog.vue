<script setup>
/**
 * Dialog lewati tahap: alasan wajib + konfirmasi.
 */
import { ref, watch } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Nama tahap. */
  tahapNama: { type: String, default: '' },
  /** Sedang mengirim. */
  loading: { type: Boolean, default: false },
});

const emit = defineEmits(['update:visible', 'confirm']);

/** Alasan lewati (wajib). */
const alasan = ref('');
/** Galat validasi lokal. */
const localError = ref('');

watch(
  () => props.visible,
  (open) => {
    if (open) {
      alasan.value = '';
      localError.value = '';
    }
  },
);

/** Tutup dialog. */
function close() {
  if (props.loading) return;
  emit('update:visible', false);
}

/** Kirim alasan. */
function submit() {
  const a = String(alasan.value || '').trim();
  if (!a) {
    localError.value = 'Alasan melewati tahap wajib diisi.';
    return;
  }
  localError.value = '';
  emit('confirm', a);
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    title="Lewati tahap"
    :subtitle="tahapNama || 'Tahap pengadaan'"
    icon="pi pi-minus-circle"
    variant="danger"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <p class="pp-skip-lead">
      Tahap tetap tampil di timeline dengan status <strong>Dilewati</strong> dan dilewati aturan urutan.
      Jadwal tahap yang belum dibuka akan digeser menyesuaikan. Hanya tahap yang belum dibuka yang dapat
      dilewati.
    </p>
    <label class="pp-skip-label" for="pp-skip-alasan">Alasan <span aria-hidden="true">*</span></label>
    <Textarea
      id="pp-skip-alasan"
      v-model="alasan"
      rows="3"
      class="w-full"
      maxlength="2000"
      placeholder="Contoh: tidak relevan untuk metode / digabung dengan tahap lain…"
      :disabled="loading"
      aria-label="Alasan melewati tahap"
    />
    <p v-if="localError" class="pp-skip-err">{{ localError }}</p>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" :disabled="loading" @click="close" />
      <Button
        label="Lewati Tahap"
        icon="pi pi-minus-circle"
        severity="danger"
        size="small"
        :loading="loading"
        @click="submit"
      />
    </template>
  </AppModalDialog>
</template>

<style scoped>
.pp-skip-lead {
  margin: 0 0 0.85rem;
  font-size: 0.85rem;
  color: var(--p-text-muted-color, #64748b);
  line-height: 1.45;
}
.pp-skip-label {
  display: block;
  font-size: 0.8rem;
  font-weight: 600;
  margin-bottom: 0.35rem;
}
.pp-skip-err {
  margin: 0.5rem 0 0;
  font-size: 0.8rem;
  color: var(--p-red-600, #dc2626);
}
</style>
