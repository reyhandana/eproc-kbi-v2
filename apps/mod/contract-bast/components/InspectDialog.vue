<script setup>
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { handoverStatusLabel } from '../../_shared/eprocBastHelpers.ts';

/** Dialog jadwal, mulai, dan hasil pemeriksaan. */
const props = defineProps({
  handover: { type: Object, default: null },
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  canInspect: { type: Boolean, default: false },
  canSubmitBast: { type: Boolean, default: false },
  hasilOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['inspect', 'issue-bast']);

/** Status permohonan yang sedang dibuka. */
function statusOf() {
  return props.handover?.handover_request_status ?? '';
}
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-search"
    title="Pemeriksaan"
    :subtitle="handover ? handoverStatusLabel(handover.handover_request_status) : 'Pilih permohonan'"
    width="min(36rem, 96vw)"
    dialog-class="cb-dialog"
  >
    <Message v-if="error" severity="error" :closable="false" size="small">{{ error }}</Message>
    <p v-if="!handover" class="cb-muted">Pilih permohonan untuk mencatat pemeriksaan.</p>
    <div v-else class="cb-form">
      <p class="cb-muted">Hasil terakhir mengikuti status {{ handoverStatusLabel(statusOf()) }}.</p>
      <template v-if="canInspect">
        <div class="cb-field">
          <label for="cb-ijadwal">Jadwal pemeriksaan</label>
          <InputText id="cb-ijadwal" v-model="form.jadwal" type="datetime-local" size="small" class="w-full" />
        </div>
        <div class="cb-actions">
          <Button
            label="Jadwalkan"
            icon="pi pi-calendar"
            size="small"
            outlined
            :disabled="statusOf() !== 'submitted' && statusOf() !== 'rectification_required'"
            :loading="saving"
            @click="emit('inspect', 'schedule')"
          />
          <Button
            label="Mulai inspeksi"
            icon="pi pi-play"
            size="small"
            outlined
            :disabled="statusOf() !== 'scheduled' && statusOf() !== 'rectification_required'"
            :loading="saving"
            @click="emit('inspect', 'start')"
          />
        </div>
        <div class="cb-field">
          <label for="cb-hasil">Hasil</label>
          <Select id="cb-hasil" v-model="form.hasil" :options="hasilOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="statusOf() !== 'inspecting'" />
        </div>
        <div class="cb-field">
          <label for="cb-catatan">Catatan</label>
          <Textarea id="cb-catatan" v-model="form.catatan" rows="3" auto-resize class="w-full" :disabled="statusOf() !== 'inspecting'" />
        </div>
        <Button label="Catat hasil" icon="pi pi-check" size="small" :disabled="statusOf() !== 'inspecting'" :loading="saving" @click="emit('inspect', 'outcome')" />
      </template>
      <Button
        v-if="canSubmitBast && statusOf() === 'accepted'"
        label="Ajukan BAST dari serah terima ini"
        icon="pi pi-file"
        size="small"
        @click="emit('issue-bast')"
      />
    </div>
  </AppModalDialog>
</template>
