<script setup>
/**
 * Dialog pengaturan penilaian kualifikasi (AppFormDialog): ambang lulus, jadwal, status, catatan.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import { KODE_LABEL, LIST_STATUS, STATUS_OPTIONS } from './kualStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Pengaturan saat ini (null = baru). */
  value: { type: Object, default: null },
  /** Ambang lulus bawaan tenant untuk pengaturan baru. */
  defaultGrade: { type: Number, default: 70 },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();

/** Nilai form (waktu = Date untuk DatePicker). */
const form = reactive({ grade: 70, mulai: null, selesai: null, status: 'draft', catatan: '' });

/** Isi ulang form tiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const k = props.value ?? {};
    Object.assign(form, {
      grade: k.kualifikasi_passing_grade != null ? Number(k.kualifikasi_passing_grade) : props.defaultGrade,
      mulai: k.kualifikasi_mulai ? new Date(k.kualifikasi_mulai) : null,
      selesai: k.kualifikasi_selesai ? new Date(k.kualifikasi_selesai) : null,
      status: k.kualifikasi_status || 'draft',
      catatan: k.kualifikasi_catatan ?? '',
    });
  },
);

/** Valid: ambang 0–100 dan rentang waktu masuk akal. */
const valid = computed(() => form.grade != null && form.grade >= 0 && form.grade <= 100 && (!form.mulai || !form.selesai || form.selesai >= form.mulai));
/** Persen kelengkapan dari isian utama. */
const percent = computed(() => Math.round(([form.grade != null, !!form.mulai, !!form.selesai, !!form.catatan.trim()].filter(Boolean).length / 4) * 100));
/** Baris ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-percentage', label: 'Ambang lulus', value: form.grade != null ? String(form.grade) : '' },
  { icon: 'pi pi-calendar', label: 'Mulai', value: form.mulai ? formatDate(form.mulai, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-clock', label: 'Selesai', value: form.selesai ? formatDate(form.selesai, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-flag', label: 'Status', value: LIST_STATUS[form.status]?.label },
]);

/** Kirim payload (waktu → ISO) ke induk. */
function onSave() {
  emit('save', {
    kualifikasi_passing_grade: form.grade,
    kualifikasi_mulai: form.mulai ? form.mulai.toISOString() : '',
    kualifikasi_selesai: form.selesai ? form.selesai.toISOString() : '',
    kualifikasi_status: form.status,
    kualifikasi_catatan: form.catatan,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-verified"
    :title="value ? `Ubah Pengaturan ${KODE_LABEL}` : `Atur ${KODE_LABEL}`"
    :badge="value ? 'Ubah Data' : 'Data Baru'"
    subtitle="Ambang lulus, jadwal, dan status penilaian"
    :saving="saving"
    :error="error"
    :percent="percent"
    :valid="valid"
    :summary-rows="summary"
    info="Penyedia melihat ambang lulus dan jadwal ini. Status 'Berjalan' membuka unggah dokumen kualifikasi; 'Selesai' mengunci penilaian dan hanya bisa dipilih bila semua penyedia sudah diputuskan."
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-percentage"></i></span>
        <div><h3 class="afd-section-title">Penilaian</h3><p class="afd-section-hint">Skor minimal agar penyedia dinyatakan lolos.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="kq-grade">Ambang lulus (0–100) <span class="afd-req">*</span></label>
          <InputNumber v-model="form.grade" input-id="kq-grade" :min="0" :max="100" :max-fraction-digits="2" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="kq-status">Status</label>
          <Select v-model="form.status" input-id="kq-status" :options="STATUS_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="kq-mulai">Mulai</label>
          <DatePicker v-model="form.mulai" input-id="kq-mulai" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="kq-selesai">Selesai</label>
          <DatePicker v-model="form.selesai" input-id="kq-selesai" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="kq-cat">Catatan</label>
          <Textarea id="kq-cat" v-model="form.catatan" rows="3" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
