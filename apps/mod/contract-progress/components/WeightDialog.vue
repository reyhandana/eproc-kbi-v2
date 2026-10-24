<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import Message from 'primevue/message';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog susunan bobot milestone aktif. */
defineProps({
  rows: { type: Array, default: () => [] },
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
    icon="pi pi-percentage"
    title="Susunan bobot"
    subtitle="Milestone aktif harus berjumlah 100%."
    width="min(36rem, 96vw)"
    dialog-class="cp-dialog"
  >
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <div class="cp-form">
      <div v-for="row in rows" :key="row.contract_milestone_id" class="cp-field">
        <label>{{ row.judul }} <span v-if="!row.active" class="cp-muted">(nonaktif)</span></label>
        <InputNumber v-model="row.bobot" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
      </div>
      <p v-if="!rows.length" class="cp-muted">Belum ada milestone pada kontrak ini.</p>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Simpan bobot" icon="pi pi-check" size="small" :loading="saving" :disabled="!rows.length" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
