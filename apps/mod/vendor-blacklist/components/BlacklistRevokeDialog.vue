<script setup>
/**
 * Dialog cabut daftar hitam — alasan wajib.
 */
import { ref, watch } from 'vue';
import Button from 'primevue/button';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** Dialog terlihat. */
  visible: { type: Boolean, default: false },
  /** Baris yang dicabut. */
  row: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Alasan pencabutan. */
const alasan = ref('');
/** Galat lokal. */
const localError = ref('');

/** Kosongkan tiap dibuka. */
watch(() => props.visible, (open) => {
  if (!open) return;
  alasan.value = '';
  localError.value = '';
});

/** Kirim bila alasan terisi. */
function onSave() {
  const text = alasan.value.trim();
  if (!text) {
    localError.value = 'Alasan pencabutan wajib diisi.';
    return;
  }
  localError.value = '';
  emit('save', {
    vendor_blacklist_id: props.row?.vendor_blacklist_id,
    alasan: text,
  });
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="danger"
    icon="pi pi-undo"
    title="Cabut daftar hitam"
    :subtitle="row?.vendor_nama || 'Penyedia kembali dapat mengikuti pengadaan bila tidak ada sanksi lain'"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <p v-if="localError || error" class="vbl-error">{{ localError || error }}</p>
    <div class="vbl-field">
      <label for="vbl-cabut">Alasan pencabutan <span class="vbl-req">*</span></label>
      <Textarea id="vbl-cabut" v-model="alasan" rows="4" maxlength="4000" class="w-full" />
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined @click="emit('update:visible', false)" />
      <Button label="Cabut" icon="pi pi-check" severity="danger" :loading="saving" @click="onSave" />
    </template>
  </AppModalDialog>
</template>
