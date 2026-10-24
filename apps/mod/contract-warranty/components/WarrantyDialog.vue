<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputGroup from 'primevue/inputgroup';
import InputGroupAddon from 'primevue/inputgroupaddon';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog tambah atau ubah masa garansi. Retensi yang sudah dilepas tidak diubah. */
defineProps({
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  retentionOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['save']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-shield"
    :title="form.contract_warranty_id ? 'Ubah masa garansi' : 'Tambah masa garansi'"
    subtitle="Tanggal mulai diisi sesuai kontrak, bukan dari berita acara serah terima."
    width="min(42rem, 96vw)"
    dialog-class="cw-dialog"
  >
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <div class="cw-form">
      <div class="cw-grid">
        <div class="cw-field cw-span">
          <label for="cw-judul">Judul <span class="cw-req">*</span></label>
          <InputText id="cw-judul" v-model="form.judul" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="cw-field">
          <label for="cw-mulai">Mulai <span class="cw-req">*</span></label>
          <DatePicker id="cw-mulai" v-model="form.starts_at" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cw-field">
          <label for="cw-selesai">Selesai <span class="cw-req">*</span></label>
          <DatePicker id="cw-selesai" v-model="form.ends_at" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cw-field">
          <label for="cw-sla-resp">Hari tanggapan</label>
          <InputNumber id="cw-sla-resp" v-model="form.sla_response_days" :min="1" :max="90" :max-fraction-digits="0" size="small" class="w-full" />
        </div>
        <div class="cw-field">
          <label for="cw-sla-done">Hari penyelesaian</label>
          <InputNumber id="cw-sla-done" v-model="form.sla_resolve_days" :min="1" :max="365" :max-fraction-digits="0" size="small" class="w-full" />
        </div>
        <div class="cw-field">
          <label for="cw-ret">Retensi</label>
          <Select
            id="cw-ret"
            v-model="form.retention_status"
            :options="retentionOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
            :disabled="form.retention_locked"
          />
        </div>
        <div v-if="form.retention_status === 'held' || form.retention_locked" class="cw-field">
          <label for="cw-nilai">Nilai retensi <span class="cw-req">*</span></label>
          <InputGroup>
            <InputGroupAddon>Rp</InputGroupAddon>
            <InputNumber id="cw-nilai" v-model="form.retention_amount" :min="0" locale="id-ID" size="small" class="w-full" :disabled="form.retention_locked" />
          </InputGroup>
        </div>
        <div class="cw-field cw-span">
          <label for="cw-ret-note">Catatan retensi</label>
          <Textarea id="cw-ret-note" v-model="form.retention_note" rows="2" auto-resize maxlength="2000" :disabled="form.retention_locked" />
        </div>
      </div>
      <p v-if="form.retention_locked" class="cw-hint">Retensi ini sudah dilepas.</p>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
