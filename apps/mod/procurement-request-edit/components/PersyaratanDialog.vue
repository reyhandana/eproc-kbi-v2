<script setup>
/**
 * Dialog tambah/ubah satu baris persyaratan ProcReq (AppFormDialog).
 */
import { computed, reactive, ref, watch } from 'vue';
import Checkbox from 'primevue/checkbox';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';

const props = defineProps({
  visible: { type: Boolean, default: false },
  /** Baris yang diubah; null = tambah. */
  item: { type: Object, default: null },
});
const emit = defineEmits(['update:visible', 'save']);

/** Draf isian dialog. */
const draft = reactive({ nama: '', wajib: false, dipilih: true, keterangan: '' });
/** Galat validasi di dalam dialog. */
const error = ref('');

const isEdit = computed(() => Boolean(props.item));

watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const it = props.item;
    draft.nama = it?.nama ?? '';
    draft.wajib = Boolean(it?.wajib);
    draft.dipilih = it?.dipilih !== false;
    draft.keterangan = it?.keterangan ?? '';
    error.value = '';
  },
);

const valid = computed(() => String(draft.nama).trim() !== '');

const summaryRows = computed(() => [
  { icon: 'pi pi-check-square', label: 'Persyaratan', value: draft.nama },
  { icon: 'pi pi-exclamation-circle', label: 'Wajib', value: draft.wajib ? 'Ya' : 'Tidak' },
  { icon: 'pi pi-check', label: 'Dipakai', value: draft.dipilih ? 'Ya' : 'Tidak' },
]);

function onSave() {
  const nama = String(draft.nama).trim();
  if (!nama) {
    error.value = 'Nama persyaratan wajib diisi.';
    return;
  }
  emit('save', {
    nama,
    wajib: Boolean(draft.wajib),
    dipilih: Boolean(draft.dipilih),
    keterangan: String(draft.keterangan ?? '').trim(),
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-check-square"
    :title="isEdit ? 'Ubah Persyaratan' : 'Tambah Persyaratan'"
    :badge="isEdit ? 'Ubah Data' : 'Data Baru'"
    subtitle="Persyaratan pengadaan untuk calon penyedia"
    :save-label="isEdit ? 'Simpan Perubahan' : 'Simpan'"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summaryRows"
    width="min(52rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="psd-nama">Persyaratan <span class="afd-req">*</span></label>
          <InputText id="psd-nama" v-model="draft.nama" size="small" class="w-full" maxlength="255" />
        </div>
        <div class="afd-field">
          <label class="flex items-center gap-2 cursor-pointer">
            <Checkbox v-model="draft.wajib" binary />
            <span>Wajib</span>
          </label>
        </div>
        <div class="afd-field">
          <label class="flex items-center gap-2 cursor-pointer">
            <Checkbox v-model="draft.dipilih" binary />
            <span>Dipakai pada pengadaan ini</span>
          </label>
        </div>
        <div class="afd-field afd-span-2">
          <label for="psd-ket">Keterangan tambahan</label>
          <Textarea id="psd-ket" v-model="draft.keterangan" rows="2" size="small" class="w-full" maxlength="500" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
