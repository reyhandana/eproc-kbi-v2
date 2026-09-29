<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Baris paket yang diubah; null = tambah baru. */
  row: { type: Object, default: null },
  /** Tahun awal untuk paket baru. */
  defaultTahun: { type: Number, default: () => new Date().getFullYear() },
  /** Pilihan jenis pengadaan [{ label, value }]. */
  jenisOptions: { type: Array, default: () => [] },
  /** Pilihan metode pengadaan [{ label, value }]. */
  metodeOptions: { type: Array, default: () => [] },
  /** Pilihan unit pengusul (Direktorat / Kantor Cabang) [{ label, value }]. */
  unitOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Pesan galat dari server untuk ditampilkan di dialog. */
  error: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'save']);

// ============================================================
// LOCAL STATE
// ============================================================
/** Isian form paket RUP (12 field ringkas). */
const form = reactive({
  plan_tahun: new Date().getFullYear(),
  plan_item_unit: '',
  plan_item_nama: '',
  jenis_pengadaan_id: null,
  metode_id: null,
  plan_item_pagu: null,
  plan_item_sumber_anggaran: '',
  plan_item_tgl_mulai_pengadaan: null,
  plan_item_tgl_target_kontrak: null,
  plan_item_uraian: '',
  plan_item_pic: '',
  plan_item_catatan: '',
});
/** Saldo paket (hanya baca) — pembanding untuk kunci pagu. */
const saldo = ref(null);
/** Pesan validasi lokal. */
const localError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Opsi unit; nilai lama di luar daftar (data terdahulu) tetap muncul agar tidak hilang. */
const unitSelectOptions = computed(() => {
  const cur = String(form.plan_item_unit || '').trim();
  if (cur && !props.unitOptions.some((o) => o.value === cur)) {
    return [...props.unitOptions, { label: cur, value: cur }];
  }
  return props.unitOptions;
});

/** Mode edit bila ada baris. */
const isEdit = computed(() => Boolean(props.row?.plan_item_id));
/** Judul dialog. */
const dialogTitle = computed(() => (isEdit.value ? 'Ubah paket RUP' : 'Tambah paket RUP'));
/** Pagu terkunci bila saldo sudah terpakai request. */
const paguLocked = computed(
  () => isEdit.value && form.plan_item_pagu != null && saldo.value != null && Number(form.plan_item_pagu) !== Number(saldo.value),
);

// ============================================================
// HELPERS
// ============================================================
/** DatePicker → YYYY-MM-DD. */
function toIsoDate(val) {
  if (!val) return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, '0');
    const d = String(val.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const text = String(val).trim();
  return text ? text.slice(0, 10) : null;
}

/** YYYY-MM-DD → Date lokal. */
function fromIsoDate(val) {
  if (!val) return null;
  const d = new Date(`${String(val).slice(0, 10)}T00:00:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

// ============================================================
// HANDLERS
// ============================================================
/** Isi form dari baris yang diubah, atau kosongkan untuk paket baru. */
function resetForm() {
  const r = props.row;
  localError.value = '';
  form.plan_tahun = r?.plan_tahun ?? props.defaultTahun;
  form.plan_item_unit = r?.plan_item_unit ?? '';
  form.plan_item_nama = r?.plan_item_nama ?? '';
  form.jenis_pengadaan_id = r?.jenis_pengadaan_id ?? null;
  form.metode_id = r?.metode_id ?? null;
  form.plan_item_pagu = r?.plan_item_pagu != null ? Number(r.plan_item_pagu) : null;
  form.plan_item_sumber_anggaran = r?.plan_item_sumber_anggaran ?? '';
  form.plan_item_tgl_mulai_pengadaan = fromIsoDate(r?.plan_item_tgl_mulai_pengadaan);
  form.plan_item_tgl_target_kontrak = fromIsoDate(r?.plan_item_tgl_target_kontrak);
  form.plan_item_uraian = r?.plan_item_uraian ?? '';
  form.plan_item_pic = r?.plan_item_pic ?? '';
  form.plan_item_catatan = r?.plan_item_catatan ?? '';
  saldo.value = r?.plan_item_saldo != null ? Number(r.plan_item_saldo) : null;
}

/** Validasi ringan lalu kirim payload; server tetap memvalidasi ulang. */
function submit() {
  localError.value = '';
  if (!form.plan_tahun) {
    localError.value = 'Tahun anggaran wajib diisi.';
    return;
  }
  if (!form.plan_item_nama.trim()) {
    localError.value = 'Nama paket wajib diisi.';
    return;
  }
  if (form.plan_item_pagu == null || Number(form.plan_item_pagu) < 0) {
    localError.value = 'Pagu wajib diisi dengan angka nol atau lebih.';
    return;
  }
  emit('save', {
    plan_item_id: props.row?.plan_item_id ?? null,
    plan_tahun: form.plan_tahun,
    plan_item_unit: String(form.plan_item_unit ?? '').trim(),
    plan_item_nama: form.plan_item_nama.trim(),
    jenis_pengadaan_id: form.jenis_pengadaan_id,
    metode_id: form.metode_id,
    plan_item_pagu: form.plan_item_pagu,
    plan_item_sumber_anggaran: form.plan_item_sumber_anggaran.trim(),
    plan_item_tgl_mulai_pengadaan: toIsoDate(form.plan_item_tgl_mulai_pengadaan),
    plan_item_tgl_target_kontrak: toIsoDate(form.plan_item_tgl_target_kontrak),
    plan_item_uraian: form.plan_item_uraian.trim(),
    plan_item_pic: form.plan_item_pic.trim(),
    plan_item_catatan: form.plan_item_catatan.trim(),
  });
}

// ============================================================
// WATCHERS
// ============================================================
watch(
  () => props.visible,
  (v) => {
    if (v) resetForm();
  },
);
</script>

<template>
  <AppModalDialog
    :key="String(row?.plan_item_id ?? 'baru')"
    :visible="visible"
    variant="primary"
    icon="pi pi-clipboard"
    :title="dialogTitle"
    subtitle="Isi data pokok paket. Lengkapi unit, jenis, metode, dan pagu sebelum diajukan untuk persetujuan."
    size="form"
    maximizable
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message v-if="localError || error" severity="error" class="mb-3" :closable="false">
      {{ localError || error }}
    </Message>
    <Message v-if="paguLocked" severity="info" class="mb-3" :closable="false">
      Pagu tidak dapat diubah karena sebagian sudah dipakai oleh permintaan pengadaan.
    </Message>

    <div class="pl-form-grid">
      <div class="pl-field">
        <label for="pl-tahun">Tahun anggaran</label>
        <InputNumber id="pl-tahun" v-model="form.plan_tahun" :use-grouping="false" :min="1900" :max="2100" fluid />
      </div>
      <div class="pl-field">
        <label for="pl-unit">Unit pengusul</label>
        <Select
          id="pl-unit"
          v-model="form.plan_item_unit"
          :options="unitSelectOptions"
          option-label="label"
          option-value="value"
          filter
          show-clear
          placeholder="Pilih direktorat"
          class="w-full"
        />
      </div>
      <div class="pl-field pl-full">
        <label for="pl-nama">Nama paket</label>
        <InputText id="pl-nama" v-model="form.plan_item_nama" maxlength="255" class="w-full" />
      </div>
      <div class="pl-field">
        <label for="pl-jenis">Jenis pengadaan</label>
        <Select
          id="pl-jenis"
          v-model="form.jenis_pengadaan_id"
          :options="jenisOptions"
          option-label="label"
          option-value="value"
          filter
          show-clear
          class="w-full"
        />
      </div>
      <div class="pl-field">
        <label for="pl-metode">Metode pengadaan</label>
        <Select
          id="pl-metode"
          v-model="form.metode_id"
          :options="metodeOptions"
          option-label="label"
          option-value="value"
          filter
          show-clear
          class="w-full"
        />
      </div>
      <div class="pl-field">
        <label for="pl-pagu">Pagu (Rp)</label>
        <InputNumber
          id="pl-pagu"
          v-model="form.plan_item_pagu"
          mode="currency"
          currency="IDR"
          locale="id-ID"
          :min="0"
          :disabled="paguLocked"
          fluid
        />
      </div>
      <div class="pl-field">
        <label for="pl-sumber">Sumber anggaran</label>
        <InputText id="pl-sumber" v-model="form.plan_item_sumber_anggaran" maxlength="255" class="w-full" />
      </div>
      <div class="pl-field">
        <label for="pl-mulai">Target mulai pengadaan</label>
        <DatePicker id="pl-mulai" v-model="form.plan_item_tgl_mulai_pengadaan" date-format="dd/mm/yy" show-icon fluid />
      </div>
      <div class="pl-field">
        <label for="pl-kontrak">Target kontrak</label>
        <DatePicker id="pl-kontrak" v-model="form.plan_item_tgl_target_kontrak" date-format="dd/mm/yy" show-icon fluid />
      </div>
      <div class="pl-field pl-full">
        <label for="pl-uraian">Uraian singkat</label>
        <Textarea id="pl-uraian" v-model="form.plan_item_uraian" rows="3" auto-resize class="w-full" />
      </div>
      <div class="pl-field">
        <label for="pl-pic">Penanggung jawab (PIC)</label>
        <InputText id="pl-pic" v-model="form.plan_item_pic" maxlength="255" class="w-full" />
      </div>
      <div class="pl-field">
        <label for="pl-catatan">Catatan</label>
        <InputText id="pl-catatan" v-model="form.plan_item_catatan" class="w-full" />
      </div>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined @click="emit('update:visible', false)" />
      <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="submit" />
    </template>
  </AppModalDialog>
</template>
