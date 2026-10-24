<script setup>
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';

/** Dialog ajukan permohonan serah terima. */
defineProps({
  form: { type: Object, required: true },
  items: { type: Array, default: () => [] },
  error: { type: String, default: '' },
  saving: { type: Boolean, default: false },
  tipeOptions: { type: Array, default: () => [] },
});

/** Terbuka atau tertutup. */
const visible = defineModel('visible', { type: Boolean, default: false });

const emit = defineEmits(['submit', 'add-item', 'remove-item']);
</script>

<template>
  <AppModalDialog
    v-model:visible="visible"
    variant="primary"
    icon="pi pi-send"
    title="Ajukan serah terima"
    subtitle="Jadwal boleh dikosongkan. Lingkup mengikuti item yang diisi."
    width="min(42rem, 96vw)"
    dialog-class="cb-dialog"
  >
    <Message v-if="error" severity="error" :closable="false" size="small">{{ error }}</Message>
    <div class="cb-form">
      <div class="cb-field">
        <label for="cb-htipe">Jenis serah terima</label>
        <Select id="cb-htipe" v-model="form.tipe" :options="tipeOptions" option-label="label" option-value="value" size="small" class="w-full" />
      </div>
      <div class="cb-field">
        <label for="cb-hjadwal">Jadwal (opsional)</label>
        <InputText id="cb-hjadwal" v-model="form.jadwal" type="datetime-local" size="small" class="w-full" />
      </div>
      <div class="cb-field">
        <span class="cb-muted">Lingkup yang diserahkan</span>
        <div v-for="(item, index) in items" :key="index" class="cb-item-row">
          <InputText v-model="item.contract_item_id" size="small" placeholder="ID item" />
          <InputText v-model="item.contract_milestone_id" size="small" placeholder="ID milestone" />
          <InputText v-model="item.qty_minta" size="small" placeholder="Jumlah" />
          <Button icon="pi pi-times" severity="danger" text size="small" aria-label="Hapus baris" @click="emit('remove-item', index)" />
        </div>
        <Button label="Tambah baris" icon="pi pi-plus" size="small" text @click="emit('add-item')" />
      </div>
    </div>
    <template #footer>
      <Button label="Batal" severity="secondary" outlined size="small" @click="visible = false" />
      <Button label="Ajukan serah terima" icon="pi pi-send" size="small" :loading="saving" @click="emit('submit')" />
    </template>
  </AppModalDialog>
</template>
