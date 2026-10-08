<script setup>
/**
 * Dialog isi pengumuman (AppFormDialog): judul, uraian, periode, kontak.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';
import '../stage-dialog.css';

const props = defineProps({
  /** v-model:visible. */
  visible: { type: Boolean, default: false },
  /** Pengumuman tersimpan (null = baru). */
  value: { type: Object, default: null },
  /** Isian awal dari data paket (dipakai bila pengumuman belum ada). */
  awal: { type: Object, default: null },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server tampil di dalam dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// Formatter tampilan SSOT
const { formatDate } = useUtils();

/** Nilai form (waktu = Date untuk DatePicker). */
const form = reactive({ judul: '', uraian: '', mulai: null, batas_akhir: null, kontak_nama: '', kontak_email: '', kontak_telp: '' });

/** Isi ulang form tiap dialog dibuka. */
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    const p = props.value ?? props.awal ?? {};
    const tgl = (x) => (x ? new Date(x) : null);
    Object.assign(form, {
      judul: p.judul ?? '',
      uraian: p.uraian ?? '',
      mulai: tgl(p.mulai),
      batas_akhir: tgl(p.batas_akhir),
      kontak_nama: p.kontak_nama ?? '',
      kontak_email: p.kontak_email ?? '',
      kontak_telp: p.kontak_telp ?? '',
    });
  },
);

/** Draf boleh belum lengkap; periode tidak boleh terbalik. */
const valid = computed(() => !(form.mulai && form.batas_akhir && form.batas_akhir < form.mulai));
/** Persen kelengkapan isian utama. */
const percent = computed(() => {
  const filled = [form.judul, form.uraian, form.mulai, form.batas_akhir, form.kontak_nama || form.kontak_email || form.kontak_telp].filter((v) => v && String(v).trim() !== '').length;
  return Math.round((filled / 5) * 100);
});
/** Baris ringkasan kanan. */
const summary = computed(() => [
  { icon: 'pi pi-megaphone', label: 'Judul', value: form.judul },
  { icon: 'pi pi-calendar', label: 'Mulai', value: form.mulai ? formatDate(form.mulai, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-clock', label: 'Batas akhir', value: form.batas_akhir ? formatDate(form.batas_akhir, 'HARI_DMY_JAM') : '' },
  { icon: 'pi pi-user', label: 'Kontak', value: form.kontak_nama },
]);

/** Kirim payload (waktu → ISO) ke induk. */
function onSave() {
  emit('save', {
    judul: form.judul,
    uraian: form.uraian,
    mulai: form.mulai ? form.mulai.toISOString() : '',
    batas_akhir: form.batas_akhir ? form.batas_akhir.toISOString() : '',
    kontak_nama: form.kontak_nama,
    kontak_email: form.kontak_email,
    kontak_telp: form.kontak_telp,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-megaphone"
    :title="value ? 'Ubah Pengumuman' : 'Buat Pengumuman'"
    badge="Pengumuman"
    subtitle="Informasi yang akan dilihat calon penyedia"
    save-label="Simpan"
    :saving="saving"
    :error="error"
    :valid="valid"
    :percent="percent"
    :summary-rows="summary"
    width="min(56rem, 98vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="pg-judul">Judul pengumuman</label>
          <InputText id="pg-judul" v-model="form.judul" maxlength="500" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="pg-uraian">Uraian</label>
          <Textarea id="pg-uraian" v-model="form.uraian" rows="6" maxlength="8000" size="small" class="w-full" />
          <small class="afd-hint">{{ form.uraian.length }}/8000 · Jelaskan lingkup pekerjaan dan hal penting bagi calon penyedia.</small>
        </div>
        <div class="afd-field">
          <label for="pg-mulai">Mulai diumumkan</label>
          <DatePicker v-model="form.mulai" input-id="pg-mulai" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="pg-batas">Batas akhir</label>
          <DatePicker v-model="form.batas_akhir" input-id="pg-batas" show-time hour-format="24" date-format="dd MM yy" show-icon show-clear size="small" class="w-full" />
          <small v-if="!valid" class="afd-hint">Batas akhir tidak boleh lebih awal dari waktu mulai.</small>
        </div>
        <div class="afd-field">
          <label for="pg-kontak">Nama kontak</label>
          <InputText id="pg-kontak" v-model="form.kontak_nama" maxlength="150" size="small" class="w-full" />
        </div>
        <div class="afd-field">
          <label for="pg-telp">Telepon kontak</label>
          <InputText id="pg-telp" v-model="form.kontak_telp" maxlength="40" size="small" class="w-full" />
        </div>
        <div class="afd-field afd-span-2">
          <label for="pg-email">Email kontak</label>
          <InputText id="pg-email" v-model="form.kontak_email" type="email" maxlength="150" size="small" class="w-full" />
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
