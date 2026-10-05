<script setup>
/**
 * Dialog jadwal & acara aanwijzing (AppFormDialog): waktu, metode, tempat, PIC, catatan, status.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import { METODE_LABEL, METODE_OPTIONS, STATUS_LABEL, STATUS_OPTIONS } from './aanwijzingStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Data aanwijzing saat ini (null = jadwal baru). */
  value: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();

/** Nilai form (waktu = Date untuk DatePicker). */
const form = reactive({ keterangan: '', mulai: null, selesai: null, metode: 'offline', lokasi: '', pic: '', pic_wa: '', catatan: '', status: 'dijadwalkan' });

/** Isi ulang form tiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const a = props.value ?? {};
    Object.assign(form, {
      keterangan: a.aanwijzing_keterangan ?? '',
      mulai: a.aanwijzing_mulai ? new Date(a.aanwijzing_mulai) : null,
      selesai: a.aanwijzing_selesai ? new Date(a.aanwijzing_selesai) : null,
      metode: a.aanwijzing_metode || 'offline',
      lokasi: a.aanwijzing_lokasi ?? '',
      pic: a.aanwijzing_pic ?? '',
      pic_wa: a.aanwijzing_pic_wa ?? '',
      catatan: a.aanwijzing_catatan ?? '',
      status: a.aanwijzing_status || 'dijadwalkan',
    });
  },
);

/** Wajib: waktu mulai. */
const valid = computed(() => !!form.mulai && (!form.selesai || form.selesai >= form.mulai));
/** Persen kelengkapan dari isian utama. */
const percent = computed(() => {
  const filled = [form.mulai, form.metode, form.lokasi, form.pic, form.keterangan].filter((v) => v && String(v).trim() !== '').length;
  return Math.round((filled / 5) * 100);
});
/** Baris ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-calendar', label: 'Mulai', value: form.mulai ? formatDate(form.mulai, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-clock', label: 'Selesai', value: form.selesai ? formatDate(form.selesai, 'HARI_DMY_JAM') : 'Sampai selesai' },
  { icon: 'pi pi-video', label: 'Metode', value: METODE_LABEL[form.metode] },
  { icon: 'pi pi-map-marker', label: 'Tempat', value: form.lokasi },
  { icon: 'pi pi-user', label: 'PIC', value: form.pic },
  { icon: 'pi pi-flag', label: 'Status', value: STATUS_LABEL[form.status] },
]);

/** Kirim payload (waktu → ISO) ke induk. */
function onSave() {
  emit('save', {
    aanwijzing_keterangan: form.keterangan,
    aanwijzing_mulai: form.mulai ? form.mulai.toISOString() : '',
    aanwijzing_selesai: form.selesai ? form.selesai.toISOString() : '',
    aanwijzing_metode: form.metode,
    aanwijzing_lokasi: form.lokasi,
    aanwijzing_pic: form.pic,
    aanwijzing_pic_wa: form.pic_wa,
    aanwijzing_catatan: form.catatan,
    aanwijzing_status: form.status,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-comments"
    :title="value ? 'Ubah Aanwijzing' : 'Setup Aanwijzing'"
    :badge="value ? 'Ubah Data' : 'Data Baru'"
    subtitle="Jadwal, tempat, dan kontak pelaksanaan penjelasan pekerjaan"
    :saving="saving"
    :error="error"
    :percent="percent"
    :valid="valid"
    :summary-rows="summary"
    info="Penyedia melihat jadwal dan tempat ini setelah tahap aanwijzing dibuka."
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-calendar"></i></span>
        <div><h3 class="afd-section-title">Jadwal &amp; acara</h3><p class="afd-section-hint">Waktu, metode, dan tempat.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="aw-ket">Deskripsi</label>
          <Textarea id="aw-ket" v-model="form.keterangan" rows="3" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="aw-mulai">Mulai acara <span class="afd-req">*</span></label>
          <DatePicker v-model="form.mulai" input-id="aw-mulai" show-time hour-format="24" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="aw-selesai">Selesai acara</label>
          <DatePicker v-model="form.selesai" input-id="aw-selesai" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
          <small class="afd-hint">Kosongkan bila sampai selesai.</small>
        </div>
        <div class="afd-field">
          <label for="aw-metode">Metode</label>
          <Select v-model="form.metode" input-id="aw-metode" :options="METODE_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="aw-status">Status</label>
          <Select v-model="form.status" input-id="aw-status" :options="STATUS_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="aw-lokasi">Tempat / tautan pertemuan</label>
          <Textarea id="aw-lokasi" v-model="form.lokasi" rows="2" size="small" class="w-full" />
        </div>
      </div>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-users"></i></span>
        <div><h3 class="afd-section-title">Kontak &amp; catatan</h3><p class="afd-section-hint">Penanggung jawab dan catatan untuk peserta.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="aw-pic">PIC</label>
          <InputText id="aw-pic" v-model="form.pic" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="aw-wa">WhatsApp</label>
          <InputText id="aw-wa" v-model="form.pic_wa" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="aw-cat">Catatan</label>
          <Textarea id="aw-cat" v-model="form.catatan" rows="3" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
