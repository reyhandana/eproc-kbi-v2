<script setup>
/**
 * Dialog data kontrak (AppFormDialog): nomor, nilai, tanggal mulai/selesai. Dipakai untuk Buat Kontrak dan Ubah Data.
 */
import { computed, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import { useUtils } from '@/composables/useUtils';
import '../stage-dialog.css';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Mode: true = buat kontrak baru, false = ubah data. */
  baru: { type: Boolean, default: false },
  /** Data awal (kontrak saat ini atau HPS paket untuk kontrak baru). */
  nomor: { type: String, default: '' },
  nilai: { type: Number, default: null },
  mulai: { type: String, default: '' },
  selesai: { type: String, default: '' },
  /** Nama pemenang (ringkasan). */
  vendorNama: { type: String, default: '' },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatRupiah, formatDate } = useUtils();

/** Nilai form. */
const nomorF = ref('');
const nilaiF = ref(null);
const mulaiF = ref(null);
const selesaiF = ref(null);

/** Isi ulang saat dibuka. */
watch(() => props.visible, (v) => {
  if (!v) return;
  nomorF.value = props.nomor;
  nilaiF.value = props.nilai;
  mulaiF.value = props.mulai ? new Date(props.mulai) : null;
  selesaiF.value = props.selesai ? new Date(props.selesai) : null;
});

/** Valid bila tanggal selesai tidak lebih awal dari mulai. */
const valid = computed(() => !(mulaiF.value && selesaiF.value && selesaiF.value < mulaiF.value));
/** Ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-trophy', label: 'Pemenang', value: props.vendorNama },
  { icon: 'pi pi-hashtag', label: 'Nomor kontrak', value: nomorF.value },
  { icon: 'pi pi-wallet', label: 'Nilai', value: nilaiF.value != null ? formatRupiah(nilaiF.value) : '' },
  { icon: 'pi pi-calendar', label: 'Mulai', value: mulaiF.value ? formatDate(mulaiF.value, 'DMY') : '' },
  { icon: 'pi pi-calendar-times', label: 'Selesai', value: selesaiF.value ? formatDate(selesaiF.value, 'DMY') : '' },
]);

/** Kirim data ke induk; tanggal dikirim sebagai tanggal lokal (tanpa pergeseran zona). */
function save() {
  const ymd = (d) => (d ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : '');
  emit('save', { contract_nomor: nomorF.value, contract_nilai: nilaiF.value, contract_mulai: ymd(mulaiF.value), contract_selesai: ymd(selesaiF.value) });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-file-edit"
    :title="baru ? 'Buat Kontrak' : 'Ubah Data Kontrak'"
    :badge="baru ? 'Data Baru' : 'Ubah Data'"
    :subtitle="vendorNama"
    :save-label="baru ? 'Buat Kontrak' : 'Simpan'"
    :saving="saving"
    :save-disabled="!valid"
    :error="error"
    :valid="valid"
    :summary-rows="summary"
    :info="baru ? 'Kontrak dibuat dari penetapan pemenang. Nilai awal mengikuti HPS paket dan dapat diubah.' : 'Perubahan data kontrak tercatat di jejak audit.'"
    width="min(56rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="save"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field">
          <label for="sk-nomor">Nomor kontrak</label>
          <InputText id="sk-nomor" v-model="nomorF" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sk-nilai">Nilai pekerjaan</label>
          <InputNumber v-model="nilaiF" input-id="sk-nilai" :min="0" :max-fraction-digits="2" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sk-mulai">Tanggal mulai</label>
          <DatePicker v-model="mulaiF" input-id="sk-mulai" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="sk-selesai">Tanggal selesai</label>
          <DatePicker v-model="selesaiF" input-id="sk-selesai" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
          <small v-if="!valid" class="afd-hint afd-hint--warn">Tanggal selesai tidak boleh lebih awal dari tanggal mulai.</small>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
