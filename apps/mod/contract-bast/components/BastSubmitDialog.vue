<script setup>
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';

/** Dialog ajukan BAST baru atau ulang. */
defineProps({
  form: { type: Object, required: true },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  locked: { type: Boolean, default: false },
  canSubmit: { type: Boolean, default: false },
  jenisOptions: { type: Array, default: () => [] },
  lingkupOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['submit']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-file"
    title="Ajukan BAST"
    subtitle="Pelaksanaan memakai serah terima yang sudah diterima."
    width="min(36rem, 96vw)"
    dialog-class="cb-dialog"
  >
    <Message v-if="error" severity="error" :closable="false" size="small">{{ error }}</Message>
    <p v-if="locked" class="cb-muted">Dokumen ini sudah disahkan dan terkunci.</p>
    <div class="cb-form">
      <div class="cb-field">
        <label for="cb-contract">Kontrak</label>
        <InputText id="cb-contract" v-model="form.contract_id" size="small" class="w-full" :disabled="locked" />
      </div>
      <div class="cb-field">
        <label for="cb-jenis">Jenis</label>
        <Select id="cb-jenis" v-model="form.bast_jenis" :options="jenisOptions" option-label="label" option-value="value" size="small" class="w-full" :disabled="locked" />
      </div>
      <div class="cb-field">
        <label for="cb-lingkup">Lingkup</label>
        <Select id="cb-lingkup" v-model="form.bast_lingkup" :options="lingkupOptions" option-label="label" option-value="value" placeholder="Tidak diisi" size="small" class="w-full" :disabled="locked" />
      </div>
      <div class="cb-field">
        <label for="cb-nomor">Nomor BAST</label>
        <InputText id="cb-nomor" v-model="form.bast_nomor" size="small" class="w-full" :disabled="locked" />
      </div>
      <div class="cb-field">
        <label for="cb-handover">Serah terima</label>
        <InputText id="cb-handover" v-model="form.handover_request_id" size="small" class="w-full" :disabled="locked" placeholder="ID serah terima yang sudah diterima" />
      </div>
      <div class="cb-field">
        <label for="cb-url">Tautan dokumen</label>
        <InputText id="cb-url" v-model="form.bast_dokumen_url" size="small" class="w-full" :disabled="locked" />
      </div>
      <div class="cb-field">
        <label for="cb-pemeriksa">ID pemeriksa</label>
        <InputText id="cb-pemeriksa" v-model="form.bast_pemeriksa_user_id" size="small" class="w-full" :disabled="locked" />
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button v-if="canSubmit" label="Ajukan BAST" icon="pi pi-send" size="small" :loading="saving" @click="emit('submit')" />
    </template>
  </AppModalDialog>
</template>
