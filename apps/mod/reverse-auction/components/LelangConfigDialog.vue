<script setup>
/**
 * Dialog konfigurasi lelang (AppFormDialog): format, harga, penurunan minimal, jadwal, anti-sniping, visibilitas.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import Select from 'primevue/select';
import { useUtils } from '@/composables/useUtils';
import { FORMAT_LABEL, FORMAT_OPTIONS, PENURUNAN_OPTIONS, VISIBILITAS_LABEL, VISIBILITAS_OPTIONS } from './lelangStatus.js';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Konfigurasi saat ini (null = baru). */
  value: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatRupiah, formatDate } = useUtils();

/** Nilai form (waktu = Date untuk DatePicker). */
const form = reactive({ format: 'english', pembuka: null, reserve: null, tipe: 'nominal', minimal: null, mulai: null, selesai: null, perpanjangan: 0, visibilitas: 'rank_saja' });

/** Isi ulang form tiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const l = props.value ?? {};
    Object.assign(form, {
      format: l.lelang_format || 'english',
      pembuka: l.lelang_harga_pembuka != null ? Number(l.lelang_harga_pembuka) : null,
      reserve: l.lelang_harga_reserve != null ? Number(l.lelang_harga_reserve) : null,
      tipe: l.lelang_penurunan_tipe || 'nominal',
      minimal: l.lelang_penurunan_minimal != null ? Number(l.lelang_penurunan_minimal) : null,
      mulai: l.lelang_mulai ? new Date(l.lelang_mulai) : null,
      selesai: l.lelang_selesai_terjadwal ? new Date(l.lelang_selesai_terjadwal) : null,
      perpanjangan: Number(l.lelang_perpanjangan_menit ?? 0),
      visibilitas: l.lelang_mode_visibilitas || 'rank_saja',
    });
  },
);

/** Valid: harga pembuka, penurunan minimal > 0, dan rentang waktu masuk akal. */
const valid = computed(() => form.pembuka != null && form.minimal != null && form.minimal > 0 && (!form.mulai || !form.selesai || form.selesai > form.mulai));
/** Persen kelengkapan dari isian utama. */
const percent = computed(() => Math.round(([form.pembuka != null, form.minimal != null, !!form.mulai, !!form.selesai].filter(Boolean).length / 4) * 100));
/** Baris ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-hammer', label: 'Format', value: FORMAT_LABEL[form.format] },
  { icon: 'pi pi-wallet', label: 'Harga pembuka', value: form.pembuka != null ? formatRupiah(form.pembuka) : '' },
  { icon: 'pi pi-arrow-down', label: 'Penurunan minimal', value: form.minimal != null ? (form.tipe === 'persentase' ? `${form.minimal}%` : formatRupiah(form.minimal)) : '' },
  { icon: 'pi pi-calendar', label: 'Mulai', value: form.mulai ? formatDate(form.mulai, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-clock', label: 'Selesai', value: form.selesai ? formatDate(form.selesai, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-eye', label: 'Visibilitas', value: VISIBILITAS_LABEL[form.visibilitas] },
]);

/** Kirim payload (waktu → ISO) ke induk. */
function onSave() {
  emit('save', {
    lelang_format: form.format,
    lelang_harga_pembuka: form.pembuka,
    lelang_harga_reserve: form.reserve,
    lelang_penurunan_tipe: form.tipe,
    lelang_penurunan_minimal: form.minimal,
    lelang_mulai: form.mulai ? form.mulai.toISOString() : '',
    lelang_selesai_terjadwal: form.selesai ? form.selesai.toISOString() : '',
    lelang_perpanjangan_menit: form.perpanjangan,
    lelang_mode_visibilitas: form.visibilitas,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-hammer"
    :title="value ? 'Ubah Konfigurasi Lelang' : 'Atur Lelang'"
    :badge="value ? 'Ubah Data' : 'Data Baru'"
    subtitle="Harga pembuka, penurunan minimal, jadwal, dan visibilitas"
    :saving="saving"
    :error="error"
    :percent="percent"
    :valid="valid"
    :summary-rows="summary"
    info="Konfigurasi hanya dapat diubah selama lelang masih terjadwal. Harga reserve tidak terlihat oleh penyedia."
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-wallet"></i></span>
        <div><h3 class="afd-section-title">Harga &amp; penurunan</h3><p class="afd-section-hint">Bid harus lebih rendah dari harga terendah saat ini dikurangi penurunan minimal.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="ra-format">Format</label>
          <Select v-model="form.format" input-id="ra-format" :options="FORMAT_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-vis">Visibilitas bagi penyedia</label>
          <Select v-model="form.visibilitas" input-id="ra-vis" :options="VISIBILITAS_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-pembuka">Harga pembuka (Rp) <span class="afd-req">*</span></label>
          <InputNumber v-model="form.pembuka" input-id="ra-pembuka" :min="0" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-reserve">Harga reserve (Rp)</label>
          <InputNumber v-model="form.reserve" input-id="ra-reserve" :min="0" locale="id-ID" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-tipe">Tipe penurunan</label>
          <Select v-model="form.tipe" input-id="ra-tipe" :options="PENURUNAN_OPTIONS" option-label="label" option-value="value" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-minimal">Penurunan minimal <span class="afd-req">*</span></label>
          <InputNumber v-model="form.minimal" input-id="ra-minimal" :min="0" :max-fraction-digits="2" size="small" class="w-full" />
        </div>
      </div>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-clock"></i></span>
        <div><h3 class="afd-section-title">Jadwal</h3><p class="afd-section-hint">Perpanjangan otomatis bila ada bid di menit terakhir.</p></div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="ra-mulai">Mulai</label>
          <DatePicker v-model="form.mulai" input-id="ra-mulai" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-selesai">Selesai</label>
          <DatePicker v-model="form.selesai" input-id="ra-selesai" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="ra-ext">Perpanjangan otomatis (menit)</label>
          <InputNumber v-model="form.perpanjangan" input-id="ra-ext" :min="0" size="small" class="w-full" />
          <small class="afd-hint">0 = tanpa perpanjangan.</small>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
