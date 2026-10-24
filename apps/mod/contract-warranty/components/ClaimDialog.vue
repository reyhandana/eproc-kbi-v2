<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog ajuan klaim pada masa garansi yang sedang dipilih. */
defineProps({
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['save']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-inbox"
    title="Ajukan klaim"
    subtitle="Kerusakan atau cacat selama masa garansi."
    width="min(36rem, 96vw)"
    dialog-class="cw-dialog"
  >
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <div class="cw-form">
      <div class="cw-field">
        <label for="cw-claim-judul">Judul <span class="cw-req">*</span></label>
        <InputText id="cw-claim-judul" v-model="form.judul" size="small" class="w-full" maxlength="255" />
      </div>
      <div class="cw-field">
        <label for="cw-claim-uraian">Uraian <span class="cw-req">*</span></label>
        <Textarea id="cw-claim-uraian" v-model="form.uraian" rows="4" auto-resize maxlength="4000" />
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Ajukan" icon="pi pi-check" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
