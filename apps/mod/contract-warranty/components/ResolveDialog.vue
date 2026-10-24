<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog tindak lanjut klaim: ditangani, selesai, atau ditolak. */
defineProps({
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  decisionOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['save']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-wrench"
    title="Tindak lanjut klaim"
    subtitle="Catat penanganan, hasil perbaikan, atau penolakan."
    width="min(36rem, 96vw)"
    dialog-class="cw-dialog"
  >
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <div class="cw-form">
      <div class="cw-field">
        <label for="cw-decision">Keputusan <span class="cw-req">*</span></label>
        <Select id="cw-decision" v-model="form.decision" :options="decisionOptions" option-label="label" option-value="value" size="small" class="w-full" />
      </div>
      <div class="cw-field">
        <label for="cw-catatan">Catatan <span v-if="form.decision !== 'in_progress'" class="cw-req">*</span></label>
        <Textarea id="cw-catatan" v-model="form.catatan" rows="4" auto-resize maxlength="2000" />
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
