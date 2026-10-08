<script setup>
/**
 * Dialog tarik pengumuman (AppModalDialog): alasan wajib.
 */
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Sedang memproses. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

/** Alasan penarikan. */
const alasan = ref('');

/** Reset saat dibuka. */
watch(() => props.visible, (v) => {
  if (v) alasan.value = '';
});

/** Valid bila alasan terisi. */
const valid = computed(() => alasan.value.trim() !== '');
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="danger"
    icon="pi pi-undo"
    title="Tarik Pengumuman"
    subtitle="Pengumuman tidak lagi berlaku sampai diterbitkan ulang"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message v-if="error" severity="error" :closable="false" class="mb-2">{{ error }}</Message>
    <label for="tk-alasan" class="block mb-1">Alasan penarikan <span class="afd-req">*</span></label>
    <Textarea id="tk-alasan" v-model="alasan" rows="4" maxlength="4000" size="small" class="w-full" />
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="emit('update:visible', false)" />
      <Button label="Tarik Pengumuman" severity="danger" size="small" :loading="saving" :disabled="!valid" @click="emit('save', alasan)" />
    </template>
  </AppModalDialog>
</template>
