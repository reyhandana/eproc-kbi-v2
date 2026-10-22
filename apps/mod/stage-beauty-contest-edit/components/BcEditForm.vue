<script setup>
/**
 * Form setup sesi Beauty Contest per penyedia: penyedia, metode (Onsite/Online/E-Beauty Contest), waktu, akses, PIC dari tim pengadaan.
 * Persist lewat beauty_contest_save di modul ini.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

const props = defineProps({
  /** Baris tahap beauty contest. */
  tahap: { type: Object, required: true },
  /** Sesi yang sedang diubah (atau { ada: false } untuk sesi baru). */
  sesi: { type: Object, default: null },
  /** Penyedia peserta yang boleh dijadwalkan: [{ vendor_id, nama }]. */
  vendors: { type: Array, default: () => [] },
  /** Anggota tim pengadaan paket (pilihan PIC): [{ user_id, nama }]. */
  tim: { type: Array, default: () => [] },
  /** Penyedia terpilih otomatis saat sesi baru (dari tombol Jadwalkan Sesi per penyedia). */
  vendorPreset: { type: String, default: '' },
});

/** Kotak pilihan metode pelaksanaan (kode DB → label produk + ikon). */
const METODE_BOXES = [
  { value: 'offline', label: 'Onsite', icon: 'pi pi-map-marker' },
  { value: 'online', label: 'Online', icon: 'pi pi-video' },
  { value: 'hybrid', label: 'E-Beauty Contest', icon: 'pi pi-desktop' },
];

/** Bantuan singkat per metode. */
const METODE_HINT = {
  offline: 'Presentasi di lokasi. Isi alamat dan tautan Google Maps.',
  online: 'Presentasi daring. Isi tautan meet (Zoom/Meet/Teams).',
  hybrid: 'Berlangsung di sistem: penyedia mengunggah bahan paparan pada sesinya.',
};

/** Nilai form yang diekspos ke parent untuk simpan. */
const form = reactive({
  vendor_id: '',
  metode: 'offline',
  mulai: null,
  selesai: null,
  lokasi: '',
  link: '',
  map_url: '',
  pic: '',
  pic_wa: '',
  keterangan: '',
  catatan: '',
});

/** Mode ubah (sesi sudah ada) → penyedia dikunci. */
const editMode = computed(() => !!props.sesi?.ada);

/** Hint metode terpilih. */
const metodeHint = computed(() => METODE_HINT[form.metode] || '');

/** Pilihan PIC = nama anggota tim pengadaan; PIC lama di luar tim tetap muncul agar tidak hilang. */
const picOptions = computed(() => {
  const names = props.tim.map((t) => String(t.nama || '').trim()).filter(Boolean);
  const current = String(form.pic || '').trim();
  if (current && !names.includes(current)) names.unshift(current);
  return [...new Set(names)];
});

/** Isi form dari props sesi. */
function seedForm() {
  const s = props.sesi;
  if (s?.ada) {
    form.vendor_id = String(s.vendor_id || '');
    form.metode = s.metode || 'offline';
    form.mulai = s.mulai ? new Date(s.mulai) : null;
    form.selesai = s.selesai ? new Date(s.selesai) : null;
    form.lokasi = String(s.lokasi || '');
    form.link = String(s.link || '');
    form.map_url = String(s.map_url || '');
    form.pic = String(s.pic || '');
    form.pic_wa = String(s.pic_wa || '');
    form.keterangan = String(s.keterangan || '');
    form.catatan = String(s.catatan || '');
  } else {
    form.vendor_id = props.vendors.some((v) => v.vendor_id === props.vendorPreset) ? props.vendorPreset : '';
    form.metode = 'offline';
    form.mulai = null;
    form.selesai = null;
    form.lokasi = '';
    form.link = '';
    form.map_url = '';
    form.pic = '';
    form.pic_wa = '';
    form.keterangan = '';
    form.catatan = '';
  }
}

watch(
  () => [props.sesi?.beauty_contest_sesi_id, props.sesi?.ada, props.tahap?.paket_tahap_id, props.vendorPreset, props.vendors.length],
  () => seedForm(),
  { immediate: true },
);

/** Payload untuk API save (status diatur server). */
function toPayload() {
  return {
    paket_tahap_id: props.tahap?.paket_tahap_id,
    ...(editMode.value ? { beauty_contest_sesi_id: props.sesi.beauty_contest_sesi_id } : { vendor_id: form.vendor_id }),
    sesi_metode: form.metode,
    sesi_mulai: form.mulai ? form.mulai.toISOString() : null,
    sesi_selesai: form.selesai ? form.selesai.toISOString() : null,
    sesi_lokasi: form.lokasi,
    sesi_link: form.link,
    sesi_map_url: form.map_url,
    sesi_pic: form.pic || '',
    sesi_pic_wa: form.pic_wa,
    sesi_keterangan: form.keterangan,
    sesi_catatan: form.catatan,
  };
}

defineExpose({ toPayload, form });
</script>

<template>
  <div class="pp-pg">
    <Message v-if="editMode" severity="info" :closable="false" class="pp-pg-msg">
      Jadwal tersimpan<template v-if="sesi.nomor"> · {{ sesi.nomor }}</template>
    </Message>
    <div class="sbe-section-head">
      <h3><i class="pi pi-trophy" aria-hidden="true"></i>{{ editMode ? 'Ubah Sesi Beauty Contest' : 'Sesi Beauty Contest Baru' }}</h3>
    </div>

    <div class="pp-pg-form">
      <!-- Penyedia: pilih saat membuat, dikunci saat mengubah -->
      <label class="pp-pg-field pp-pg-field--full">
        <span>Penyedia <em>*</em></span>
        <InputText v-if="editMode" :model-value="sesi.vendor_nama || '—'" size="small" class="w-full" disabled />
        <Select
          v-else
          v-model="form.vendor_id"
          :options="vendors"
          option-label="nama"
          option-value="vendor_id"
          size="small"
          class="w-full"
          filter
          placeholder="Pilih penyedia peserta"
          empty-message="Semua penyedia peserta sudah punya sesi aktif"
        />
      </label>

      <!-- Metode pelaksanaan: kotak pilihan -->
      <div class="pp-pg-field pp-pg-field--full">
        <span id="sbe-metode-label">Metode pelaksanaan <em>*</em></span>
        <div class="sbe-metode" role="radiogroup" aria-labelledby="sbe-metode-label">
          <button
            v-for="m in METODE_BOXES"
            :key="m.value"
            type="button"
            role="radio"
            class="sbe-metode-box"
            :class="{ 'is-active': form.metode === m.value }"
            :aria-checked="form.metode === m.value"
            @click="form.metode = m.value"
          >
            <i :class="m.icon" aria-hidden="true"></i>
            <span>{{ m.label }}</span>
          </button>
        </div>
        <small v-if="metodeHint" class="pp-pg-muted">{{ metodeHint }}</small>
      </div>

      <label class="pp-pg-field">
        <span>Mulai <em>*</em></span>
        <DatePicker v-model="form.mulai" show-time hour-format="24" date-format="dd/mm/yy" size="small" class="w-full" show-icon />
      </label>
      <label class="pp-pg-field">
        <span>Selesai</span>
        <DatePicker v-model="form.selesai" show-time hour-format="24" date-format="dd/mm/yy" size="small" class="w-full" show-icon />
      </label>

      <!-- Online: tautan meet -->
      <label v-if="form.metode === 'online'" class="pp-pg-field pp-pg-field--full">
        <span>Tautan meet <em>*</em></span>
        <InputText v-model="form.link" size="small" class="w-full" placeholder="https://meet.google.com/…" />
      </label>

      <!-- Onsite: lokasi + peta -->
      <template v-else-if="form.metode === 'offline'">
        <label class="pp-pg-field pp-pg-field--full">
          <span>Alamat / lokasi <em>*</em></span>
          <InputText v-model="form.lokasi" size="small" class="w-full" placeholder="Jl. …, Kota" />
        </label>
        <label class="pp-pg-field pp-pg-field--full">
          <span>Tautan Google Maps</span>
          <InputText v-model="form.map_url" size="small" class="w-full" placeholder="https://maps.google.com/…" />
        </label>
      </template>

      <!-- PIC: dipilih dari tim pengadaan paket -->
      <label class="pp-pg-field">
        <span>PIC</span>
        <Select
          v-model="form.pic"
          :options="picOptions"
          size="small"
          class="w-full"
          show-clear
          filter
          placeholder="Pilih dari tim pengadaan"
          empty-message="Belum ada anggota tim pengadaan"
        />
      </label>
      <label class="pp-pg-field">
        <span>WA PIC</span>
        <InputText v-model="form.pic_wa" size="small" class="w-full" />
      </label>
      <label class="pp-pg-field pp-pg-field--full">
        <span>Keterangan</span>
        <Textarea v-model="form.keterangan" rows="2" class="w-full" auto-resize />
      </label>
      <label class="pp-pg-field pp-pg-field--full">
        <span>Catatan internal</span>
        <Textarea v-model="form.catatan" rows="2" class="w-full" auto-resize />
      </label>
    </div>
  </div>
</template>
