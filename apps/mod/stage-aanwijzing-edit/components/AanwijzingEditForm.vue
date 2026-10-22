<script setup>
/**
 * Form setup jadwal Aanwijzing: metode (onsite/online/e-aanwijzing), waktu, akses, PIC.
 * Persist lewat aanwijzing_save di modul ini.
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import { METODE_HINT, METODE_OPTIONS, STATUS_LABEL } from '../../_shared/eprocAanwijzingStageConfig.js';

const props = defineProps({
  /** Baris tahap aktif. */
  tahap: { type: Object, required: true },
  /** Header paket. */
  paket: { type: Object, default: null },
  /** Data meeting yang sudah ada (atau { ada: false }). */
  aanwijzing: { type: Object, default: null },
});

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
  status: 'dijadwalkan',
});

/** Hint metode terpilih (bantuan singkat di samping field). */
const metodeHint = computed(() => METODE_HINT[form.metode] || '');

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
    form.status = aw.status || 'dijadwalkan';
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
    form.status = 'dijadwalkan';
  }
}

watch(
  () => [props.aanwijzing?.aanwijzing_id, props.aanwijzing?.ada, props.tahap?.paket_tahap_id],
  () => seedForm(),
  { immediate: true },
);

/** Payload untuk API save. */
function toPayload() {
  return {
    paket_tahap_id: props.tahap?.paket_tahap_id,
    aanwijzing_metode: form.metode,
    aanwijzing_mulai: form.mulai ? form.mulai.toISOString() : null,
    aanwijzing_selesai: form.selesai ? form.selesai.toISOString() : null,
    aanwijzing_lokasi: form.lokasi,
    aanwijzing_link: form.link,
    aanwijzing_map_url: form.map_url,
    aanwijzing_pic: form.pic,
    aanwijzing_pic_wa: form.pic_wa,
    aanwijzing_keterangan: form.keterangan,
    aanwijzing_catatan: form.catatan,
    aanwijzing_status: form.status || 'dijadwalkan',
  };
}

defineExpose({ toPayload, form });
</script>

<template>
  <div class="pp-pg">
    <Message v-if="aanwijzing?.ada" severity="info" :closable="false" class="pp-pg-msg">
      Jadwal tersimpan
      <template v-if="aanwijzing.nomor"> · {{ aanwijzing.nomor }}</template>
      <template v-if="aanwijzing.status"> · {{ STATUS_LABEL[aanwijzing.status] || aanwijzing.status }}</template>
    </Message>
    <Message v-else severity="warn" :closable="false" class="pp-pg-msg">
      Belum ada jadwal. Lengkapi form lalu simpan agar tahap Aanwijzing bisa dibuka.
    </Message>

    <section class="pp-pg-card">
      <header class="pp-pg-card-head">
        <h3><i class="pi pi-comments" aria-hidden="true"></i>Setup Aanwijzing</h3>
        <span class="pp-pg-pill pp-pg-pill--accent">{{ METODE_OPTIONS.find((o) => o.value === form.metode)?.label || form.metode }}</span>
      </header>

      <p v-if="metodeHint" class="pp-pg-muted" style="margin: 0 0 0.65rem">{{ metodeHint }}</p>

      <div class="pp-pg-form">
        <label class="pp-pg-field">
          <span>Metode pelaksanaan <em>*</em></span>
          <Select
            v-model="form.metode"
            :options="METODE_OPTIONS"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </label>
        <label class="pp-pg-field">
          <span>Status acara</span>
          <Select
            v-model="form.status"
            :options="[
              { value: 'dijadwalkan', label: 'Dijadwalkan' },
              { value: 'berlangsung', label: 'Berlangsung' },
              { value: 'selesai', label: 'Selesai' },
            ]"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </label>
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

        <!-- Hybrid: akses di modul process -->
        <Message v-else severity="info" :closable="false" class="pp-pg-field--full">
          E-Aanwijzing dibuka di modul proses (bahan, peserta, forum). Unggah bahan setelah jadwal disimpan.
        </Message>

        <label class="pp-pg-field">
          <span>PIC</span>
          <InputText v-model="form.pic" size="small" class="w-full" />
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
    </section>
  </div>
</template>
