<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

/** Dialog syarat pencairan pada termin yang sedang dibuka. */
defineProps({
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  typeOptions: { type: Array, default: () => [] },
  statusOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['save']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    dialog-class="cpm-dialog"
    variant="primary"
    icon="pi pi-list-check"
    title="Syarat pencairan"
    subtitle="Pada tahap ini syarat belum mengunci persetujuan tagihan."
    size="md"
  >
    <div class="cpm-stack">
      <Message v-if="error" severity="error" :closable="false" size="small">{{ error }}</Message>
      <div class="cpm-field">
        <label for="cpm-req-tipe">Jenis <span class="cpm-req">*</span></label>
        <Select v-model="form.tipe" input-id="cpm-req-tipe" :options="typeOptions" option-label="label" option-value="value" size="small" />
      </div>
      <div class="cpm-field">
        <label for="cpm-req-status">Status</label>
        <Select v-model="form.status" input-id="cpm-req-status" :options="statusOptions" option-label="label" option-value="value" size="small" />
      </div>
      <div class="cpm-field">
        <label for="cpm-req-note">Catatan</label>
        <Textarea id="cpm-req-note" v-model="form.catatan" rows="3" auto-resize />
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Simpan" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
