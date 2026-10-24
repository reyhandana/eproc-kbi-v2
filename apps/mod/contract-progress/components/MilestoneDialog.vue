<script setup>
// ============================================================
// IMPORTS
// ============================================================
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';

// ============================================================
// PROPS / EMITS
// ============================================================
/** Dialog tambah atau ubah satu milestone. */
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
    icon="pi pi-flag"
    :title="form.contract_milestone_id ? 'Ubah milestone' : 'Tambah milestone'"
    subtitle="Bobot satu per satu. Jumlah 100% disimpan lewat susunan bobot."
    width="min(42rem, 96vw)"
    dialog-class="cp-dialog"
  >
    <Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
    <div class="cp-form">
      <div class="cp-grid">
        <div class="cp-field cp-span">
          <label for="cp-judul">Judul <span class="cp-req">*</span></label>
          <InputText id="cp-judul" v-model="form.judul" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="cp-field">
          <label for="cp-bobot">Bobot <span class="cp-req">*</span></label>
          <InputNumber id="cp-bobot" v-model="form.bobot" :min="0" :max="100" :max-fraction-digits="2" suffix=" %" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="cp-field">
          <label for="cp-urutan">Urutan</label>
          <InputNumber id="cp-urutan" v-model="form.urutan" :min="0" :max="9999" :max-fraction-digits="0" size="small" class="w-full" />
        </div>
        <div class="cp-field">
          <label for="cp-mulai">Mulai</label>
          <DatePicker id="cp-mulai" v-model="form.mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cp-field">
          <label for="cp-selesai">Selesai</label>
          <DatePicker id="cp-selesai" v-model="form.selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cp-field">
          <label for="cp-tempo">Jatuh tempo</label>
          <DatePicker id="cp-tempo" v-model="form.jatuh_tempo" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="cp-field">
          <label for="cp-pic">Penanggung jawab</label>
          <InputText id="cp-pic" v-model="form.pic_user_id" size="small" class="w-full" maxlength="50" />
        </div>
        <div class="cp-field cp-span">
          <label for="cp-deliver">Hasil yang diharapkan</label>
          <Textarea id="cp-deliver" v-model="form.deliverable" rows="3" auto-resize maxlength="4000" />
        </div>
        <div class="cp-field cp-span">
          <div class="flex align-items-center gap-2">
            <Checkbox v-model="form.aktif" binary input-id="cp-aktif" />
            <label for="cp-aktif">Milestone aktif (dihitung dalam bobot)</label>
          </div>
        </div>
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="emit('save')" />
    </template>
  </AppModalDialog>
</template>
