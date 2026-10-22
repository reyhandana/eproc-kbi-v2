<script setup>
/**
 * Form setup jadwal Aanwijzing: metode (kotak pilihan Onsite/Online/E-Aanwijzing), waktu, akses, PIC dari tim pengadaan.
 * Persist lewat aanwijzing_save di modul ini.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { METODE_HINT } from '../../_shared/eprocAanwijzingStageConfig.js';

const props = defineProps({
  /** Baris tahap aktif. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Data meeting yang sudah ada (atau { ada: false }). */
  aanwijzing: { type: Object, default: null },
  /** Anggota tim pengadaan paket (pilihan PIC): [{ user_id, nama }]. */
  tim: { type: Array, default: () => [] },
});

/** Kotak pilihan metode pelaksanaan (kode DB → label produk + ikon). */
const METODE_BOXES = [
  { value: 'offline', label: 'Onsite', icon: 'pi pi-map-marker' },
  { value: 'online', label: 'Online', icon: 'pi pi-video' },
  { value: 'hybrid', label: 'E-Aanwijzing', icon: 'pi pi-comments' },
];

/** Nilai form yang diekspos ke parent untuk simpan. */
const form = reactive({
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

/** Hint metode terpilih (bantuan singkat di bawah kotak pilihan). */
const metodeHint = computed(() => METODE_HINT[form.metode] || '');

/** Pilihan PIC = nama anggota tim pengadaan; PIC lama di luar tim tetap muncul agar tidak hilang. */
const picOptions = computed(() => {
  const names = props.tim.map((t) => String(t.nama || '').trim()).filter(Boolean);
  const current = String(form.pic || '').trim();
  if (current && !names.includes(current)) names.unshift(current);
  return [...new Set(names)];
});

/** Isi form dari props meeting. */
function seedForm() {
  const aw = props.aanwijzing;
  if (aw?.ada) {
    form.metode = aw.metode || 'offline';
    form.mulai = aw.mulai ? new Date(aw.mulai) : null;
    form.selesai = aw.selesai ? new Date(aw.selesai) : null;
    form.lokasi = String(aw.lokasi || '');
    form.link = String(aw.link || '');
    form.map_url = String(aw.map_url || '');
    form.pic = String(aw.pic || '');
    form.pic_wa = String(aw.pic_wa || '');
    form.keterangan = String(aw.keterangan || '');
    form.catatan = String(aw.catatan || '');
  } else {
    form.metode = 'offline';
    form.mulai = props.tahap?.mulai ? new Date(props.tahap.mulai) : null;
    form.selesai = props.tahap?.selesai ? new Date(props.tahap.selesai) : null;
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
  () => [props.aanwijzing?.aanwijzing_id, props.aanwijzing?.ada, props.tahap?.paket_tahap_id],
  () => seedForm(),
  { immediate: true },
);

/** Payload untuk API save (status tidak dikirim; diatur server). */
function toPayload() {
  return {
    paket_tahap_id: props.tahap?.paket_tahap_id,
    aanwijzing_metode: form.metode,
    aanwijzing_mulai: form.mulai ? form.mulai.toISOString() : null,
    aanwijzing_selesai: form.selesai ? form.selesai.toISOString() : null,
    aanwijzing_lokasi: form.lokasi,
    aanwijzing_link: form.link,
    aanwijzing_map_url: form.map_url,
    aanwijzing_pic: form.pic || '',
    aanwijzing_pic_wa: form.pic_wa,
    aanwijzing_keterangan: form.keterangan,
    aanwijzing_catatan: form.catatan,
  };
}

defineExpose({ toPayload, form });
</script>

<template>
  <div class="pp-pg">
    <Message v-if="aanwijzing?.ada" severity="info" :closable="false" class="pp-pg-msg">
      Jadwal tersimpan<template v-if="aanwijzing.nomor"> · {{ aanwijzing.nomor }}</template>
    </Message>
    <div class="sae-section-head">
      <h3><i class="pi pi-comments" aria-hidden="true"></i>Setup Aanwijzing</h3>
    </div>

    <div class="pp-pg-form">
      <!-- Metode pelaksanaan: kotak pilihan -->
      <div class="pp-pg-field pp-pg-field--full">
        <span id="sae-metode-label">Metode pelaksanaan <em>*</em></span>
        <div class="sae-metode" role="radiogroup" aria-labelledby="sae-metode-label">
          <button
            v-for="m in METODE_BOXES"
            :key="m.value"
            type="button"
            role="radio"
            class="sae-metode-box"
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

      <!-- Offline: lokasi + map -->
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
