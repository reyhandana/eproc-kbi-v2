<script setup>
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

/** Dialog catat atau ubah temuan pemeriksaan. */
defineProps({
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  canEdit: { type: Boolean, default: false },
  inspectionOptions: { type: Array, default: () => [] },
  tingkatOptions: { type: Array, default: () => [] },
  statusOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['save', 'reset']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-list"
    :title="form.inspection_finding_id ? 'Ubah temuan' : 'Temuan baru'"
    subtitle="Temuan penghalang yang masih terbuka menolak hasil diterima."
    width="min(36rem, 96vw)"
    dialog-class="cb-dialog"
  >
    <Message v-if="error" severity="error" :closable="false" size="small">{{ error }}</Message>
    <p v-if="!canEdit" class="cb-muted">Pilih serah terima yang sedang diperiksa atau diperbaiki.</p>
    <div v-else class="cb-form">
      <div class="cb-field">
        <label for="cb-ins">Pemeriksaan</label>
        <Select
          id="cb-ins"
          v-model="form.handover_inspection_id"
          :options="inspectionOptions"
          option-label="label"
          option-value="value"
          placeholder="Pilih pemeriksaan"
          size="small"
          class="w-full"
          :disabled="!!form.inspection_finding_id"
        />
      </div>
      <div class="cb-field">
        <label for="cb-uraian">Uraian temuan</label>
        <Textarea id="cb-uraian" v-model="form.uraian" rows="3" auto-resize class="w-full" />
      </div>
      <div class="cb-field">
        <label for="cb-tingkat">Tingkat</label>
        <Select id="cb-tingkat" v-model="form.tingkat" :options="tingkatOptions" option-label="label" option-value="value" size="small" class="w-full" />
      </div>
      <div class="cb-field">
        <label for="cb-fstatus">Status</label>
        <Select id="cb-fstatus" v-model="form.status" :options="statusOptions" option-label="label" option-value="value" size="small" class="w-full" />
      </div>
      <div class="cb-field">
        <label for="cb-due">Jatuh tempo</label>
        <InputText id="cb-due" v-model="form.jatuh_tempo" type="date" size="small" class="w-full" />
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Temuan baru" icon="pi pi-plus" size="small" severity="secondary" outlined @click="emit('reset')" />
      <Button v-if="canEdit" label="Simpan temuan" icon="pi pi-save" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
