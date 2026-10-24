<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog pelepasan retensi. Nilai yang ditahan hanya ditampilkan. */
defineProps({
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  amountLabel: { type: String, default: '—' },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });
/** Catatan pelepasan. */
const note = defineModel('note', { type: String, default: '' });

const emit = defineEmits(['save']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-unlock"
    title="Lepas retensi"
    subtitle="Hanya bila tidak ada klaim yang masih terbuka."
    size="sm"
    dialog-class="cw-dialog"
  >
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <p class="cw-hint">Nilai ditahan: {{ amountLabel }}</p>
    <div class="cw-field">
      <label for="cw-release-note">Catatan</label>
      <Textarea id="cw-release-note" v-model="note" rows="3" auto-resize maxlength="2000" />
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Lepas retensi" icon="pi pi-unlock" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
