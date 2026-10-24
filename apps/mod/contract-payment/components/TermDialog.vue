<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import Message from 'primevue/message';
import Select from 'primevue/select';

/** Dialog tambah atau ubah satu termin. */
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
    icon="pi pi-wallet"
    :title="form.contract_payment_term_id ? 'Ubah termin' : 'Tambah termin'"
    subtitle="Uang muka, retensi, dan jenis lain tidak dijumlahkan ke nilai berjalan."
    size="form"
  >
    <div class="cpm-stack">
      <Message v-if="error" severity="error" :closable="false" size="small">{{ error }}</Message>
      <div class="cpm-grid">
        <div class="cpm-field">
          <label for="cpm-urutan">Urutan <span class="cpm-req">*</span></label>
          <InputNumber id="cpm-urutan" v-model="form.urutan" :min="1" :use-grouping="false" size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-tipe">Jenis</label>
          <Select v-model="form.tipe" input-id="cpm-tipe" :options="typeOptions" option-label="label" option-value="value" size="small" />
        </div>
        <div class="cpm-field">
          <label for="cpm-nilai">Nilai</label>
          <InputNumber id="cpm-nilai" v-model="form.nilai" mode="currency" currency="IDR" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-persen">Persen</label>
          <InputNumber id="cpm-persen" v-model="form.persen" :min="0" :max="100" suffix=" %" size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-due">Jatuh tempo</label>
          <DatePicker id="cpm-due" v-model="form.jatuh_tempo" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cpm-field">
          <label for="cpm-term-status">Status jadwal</label>
          <Select v-model="form.status" input-id="cpm-term-status" :options="statusOptions" option-label="label" option-value="value" size="small" />
        </div>
      </div>
      <div class="cpm-actions">
        <Checkbox v-model="form.reconcile" input-id="cpm-reconcile" binary />
        <label for="cpm-reconcile">Samakan total termin dengan nilai berjalan</label>
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Simpan" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
