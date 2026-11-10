<script setup>
/**
 * Form ubah tahap Pengumuman — isian resmi (judul, uraian, periode, kontak) + jadwal tahap.
 * Lampiran dan aksi simpan/terbit/tarik dikelola induk (`stage-pengumuman-edit.vue`).
 */
import { computed, reactive, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';
import { useUtils } from '@/composables/useUtils';

const props = defineProps({
  /** Baris tahap aktif (paket_tahap_*). */
  tahap: { type: Object, required: true },
  /** Header paket (judul, kode, metode_*). */
  paket: { type: Object, default: null },
  /** Pengumuman tersimpan (null bila belum dibuat). */
  pengumuman: { type: Object, default: null },
  /** Isian awal saat belum ada pengumuman (judul/uraian/mulai/batas dari paket + tahap). */
  isianAwal: { type: Object, default: null },
  /** Form dikunci (tahap belum berjalan atau pengumuman sedang tayang). */
  readonly: { type: Boolean, default: false },
  /** Hanya dua tanggal pendaftaran. */
  hanyaPeriode: { type: Boolean, default: false },
});

// Formatter tanggal.
const { formatDate } = useUtils();

/** Kode metode paket (fallback: tender). */
const metodeKode = computed(() => String(props.paket?.metode_kode || 'tender'));
/** Tender selalu publikasi. Metode lain mengikuti saklar paket. */
const pakaiPublikasi = computed(() => metodeKode.value === 'tender' || props.paket?.pakai_publikasi === true);
/** Bukan tender → petunjuk kirim undangan. */
const showUndangan = computed(() => metodeKode.value !== 'tender');

/** State isian form (sesuai kolom paket_pengumuman). */
const form = reactive({
  judul: '',
  uraian: '',
  mulai: null,
  batas_akhir: null,
  kontak_nama: '',
  kontak_email: '',
  kontak_telp: '',
  pendaftaran_mulai: null,
  pendaftaran_batas_akhir: null,
});

/** Tanggal ISO/DB → Date atau null. */
function toDate(v) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Isi form dari pengumuman tersimpan; bila belum ada, dari isian awal. */
function seedForm() {
  const src = props.pengumuman || props.isianAwal || {};
  form.judul = String(src.judul || '');
  form.uraian = String(src.uraian || '');
  form.mulai = toDate(src.mulai);
  form.batas_akhir = toDate(src.batas_akhir);
  form.kontak_nama = String(props.pengumuman?.kontak_nama || '');
  form.kontak_email = String(props.pengumuman?.kontak_email || '');
  form.kontak_telp = String(props.pengumuman?.kontak_telp || '');
  form.pendaftaran_mulai = toDate(src.pendaftaran_mulai);
  form.pendaftaran_batas_akhir = toDate(src.pendaftaran_batas_akhir);
}

watch(
  () => [props.pengumuman, props.isianAwal],
  () => seedForm(),
  { immediate: true },
);

/** Payload simpan (tanggal diserialisasi ISO). */
function toPayload() {
  return {
    paket_tahap_id: props.tahap?.paket_tahap_id,
    judul: form.judul,
    uraian: form.uraian,
    mulai: form.mulai ? form.mulai.toISOString() : '',
    batas_akhir: form.batas_akhir ? form.batas_akhir.toISOString() : '',
    kontak_nama: form.kontak_nama,
    kontak_email: form.kontak_email,
    kontak_telp: form.kontak_telp,
    pendaftaran_mulai: form.pendaftaran_mulai ? form.pendaftaran_mulai.toISOString() : '',
    pendaftaran_batas_akhir: form.pendaftaran_batas_akhir ? form.pendaftaran_batas_akhir.toISOString() : '',
  };
}

/** Format tanggal singkat. */
function tgl(v) {
  return v ? formatDate(v, 'DM3Y') : '—';
}

defineExpose({ toPayload });
</script>

<template>
  <div class="pp-pg">
    <!-- Isian resmi pengumuman -->
    <section v-if="pakaiPublikasi && !hanyaPeriode" class="pp-pg-card">
      <header class="pp-pg-card-head">
        <h3><i class="pi pi-megaphone" aria-hidden="true"></i>Informasi Pengumuman</h3>
        <span v-if="pengumuman?.nomor" class="pp-pg-pill pp-pg-pill--accent">{{ pengumuman.nomor }}</span>
        <span v-else class="pp-pg-muted">Nomor dibuat otomatis saat pertama disimpan</span>
      </header>
      <div class="pp-pg-form">
        <label class="pp-pg-field pp-pg-field--full">
          <span>Judul pengumuman <em>*</em></span>
          <InputText v-model="form.judul" size="small" class="w-full" maxlength="500" :disabled="readonly" />
        </label>
        <label class="pp-pg-field">
          <span>Mulai tayang <em>*</em></span>
          <DatePicker v-model="form.mulai" show-time hour-format="24" date-format="dd/mm/yy" size="small" class="w-full" show-icon :disabled="readonly" />
        </label>
        <label class="pp-pg-field">
          <span>Batas akhir pengumuman <em>*</em></span>
          <DatePicker v-model="form.batas_akhir" show-time hour-format="24" date-format="dd/mm/yy" size="small" class="w-full" show-icon :disabled="readonly" />
        </label>
        <label class="pp-pg-field pp-pg-field--full">
          <span>Uraian pengumuman <em>*</em></span>
          <Textarea v-model="form.uraian" rows="5" class="w-full" auto-resize maxlength="8000" :disabled="readonly" />
          <small class="pp-pg-muted">{{ form.uraian.length }}/8000 · Isi ini yang dibaca penyedia pada pengumuman resmi.</small>
        </label>
      </div>
    </section>

    <!-- Kontak -->
    <section v-if="pakaiPublikasi && !hanyaPeriode" class="pp-pg-card">
      <header class="pp-pg-card-head">
        <h3><i class="pi pi-phone" aria-hidden="true"></i>Narahubung</h3>
        <span class="pp-pg-muted">Opsional · tampil bagi penyedia</span>
      </header>
      <div class="pp-pg-form">
        <label class="pp-pg-field pp-pg-field--full">
          <span>Nama narahubung</span>
          <InputText v-model="form.kontak_nama" size="small" class="w-full" maxlength="150" :disabled="readonly" />
        </label>
        <label class="pp-pg-field">
          <span>Email</span>
          <InputText v-model="form.kontak_email" size="small" class="w-full" maxlength="150" type="email" :disabled="readonly" />
        </label>
        <label class="pp-pg-field">
          <span>Telepon</span>
          <InputText v-model="form.kontak_telp" size="small" class="w-full" maxlength="40" :disabled="readonly" />
        </label>
      </div>
    </section>

    <section class="pp-pg-card">
      <header v-if="!hanyaPeriode" class="pp-pg-card-head">
        <h3><i class="pi pi-calendar" aria-hidden="true"></i>Periode pendaftaran</h3>
      </header>
      <div class="pp-pg-form" :class="{ 'pp-pg-form--stack': hanyaPeriode }">
        <label class="pp-pg-field">
          <span>Mulai pendaftaran</span>
          <DatePicker v-model="form.pendaftaran_mulai" show-time hour-format="24" date-format="dd MM yy" size="small" class="w-full" show-icon :disabled="readonly" />
        </label>
        <label class="pp-pg-field">
          <span>Batas akhir pendaftaran</span>
          <DatePicker v-model="form.pendaftaran_batas_akhir" show-time hour-format="24" date-format="dd MM yy" size="small" class="w-full" show-icon :disabled="readonly" />
        </label>
        <p class="pp-pg-muted pp-pg-field--full">Isi kedua tanggal, atau kosongkan keduanya.</p>
      </div>
    </section>

    <Message v-if="showUndangan && !hanyaPeriode" severity="info" :closable="false" class="pp-pg-msg">
      Undangan email ke penyedia dikelola lewat tombol <strong>Kirim Undangan</strong> di kertas kerja tahap Pengumuman.
    </Message>

    <!-- Ringkas jadwal tahap -->
    <section v-if="!hanyaPeriode" class="pp-pg-card pp-pg-card--soft">
      <header class="pp-pg-card-head">
        <h3><i class="pi pi-calendar" aria-hidden="true"></i>Jadwal tahap</h3>
      </header>
      <dl class="pp-pg-meta">
        <div><dt>Mulai</dt><dd>{{ tgl(tahap.mulai) }}</dd></div>
        <div><dt>Selesai</dt><dd>{{ tgl(tahap.selesai) }}</dd></div>
        <div><dt>Kode</dt><dd>{{ tahap.tahap_kode || '—' }}</dd></div>
        <div><dt>Penanggung jawab</dt><dd>Tim Pengadaan</dd></div>
      </dl>
    </section>
  </div>
</template>
