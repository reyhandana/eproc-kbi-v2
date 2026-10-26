<script setup>
/**
 * Dialog kegiatan manual agenda: mode create / edit / view (view = baca saja).
 */
import { computed, reactive, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';

const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Mode tampilan: create | edit | view. */
  mode: { type: String, default: 'create' },
  /** Nilai awal form (paket_id, judul, uraian, mulai, selesai, all_day, warna). */
  initial: { type: Object, default: () => ({}) },
  /** Opsi paket {paket_id, paket_kode, paket_judul}. */
  paketOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan / menghapus. */
  saving: { type: Boolean, default: false },
  /** Pesan galat dari server untuk ditampilkan di dalam dialog. */
  errorMessage: { type: String, default: '' },
  /** Boleh mengubah (agenda_update / agenda_insert). */
  canSave: { type: Boolean, default: false },
  /** Boleh menghapus (agenda_delete). */
  canDelete: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'save', 'delete', 'switch-edit', 'search-paket']);

/** Warna default kegiatan manual. */
const DEFAULT_COLOR = '#2563eb';

/** Nilai form yang sedang diisi. */
const form = reactive({
  paket_id: '',
  judul: '',
  uraian: '',
  mulai: null,
  selesai: null,
  all_day: false,
  warna: DEFAULT_COLOR,
});
/** Pesan validasi sisi klien. */
const localError = ref('');
/** Timer debounce pencarian paket. */
let searchTimer = null;

/** Hanya baca bila mode view. */
const readonly = computed(() => props.mode === 'view');
/** Judul dialog menurut mode. */
const dialogTitle = computed(() => {
  if (props.mode === 'create') return 'Tambah Kegiatan';
  if (props.mode === 'edit') return 'Ubah Kegiatan';
  return 'Detail Kegiatan';
});
/** Opsi paket dengan label gabungan kode + judul. */
const paketItems = computed(() =>
  props.paketOptions.map((p) => ({
    value: p.paket_id,
    label: [p.paket_kode, p.paket_judul].filter(Boolean).join(' — '),
  })),
);
/** Hex valid untuk input color native. */
const colorHex = computed(() => (/^#[0-9a-fA-F]{6}$/.test(form.warna) ? form.warna : DEFAULT_COLOR));

// Isi ulang form setiap dialog dibuka.
watch(
  () => props.visible,
  (v) => {
    if (!v) return;
    localError.value = '';
    const i = props.initial ?? {};
    form.paket_id = i.paket_id ?? '';
    form.judul = i.judul ?? '';
    form.uraian = i.uraian ?? '';
    form.mulai = i.mulai ? new Date(i.mulai) : null;
    form.selesai = i.selesai ? new Date(i.selesai) : null;
    form.all_day = Boolean(i.all_day);
    form.warna = i.warna || DEFAULT_COLOR;
  },
  { immediate: true },
);

/** Pencarian paket di server dengan jeda singkat. */
function onPaketFilter(e) {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => emit('search-paket', String(e?.value ?? '')), 300);
}

/** Validasi klien lalu kirim payload ke induk. */
function onSave() {
  localError.value = '';
  if (!form.judul.trim()) {
    localError.value = 'Judul kegiatan wajib diisi.';
    return;
  }
  if (!form.paket_id) {
    localError.value = 'Paket wajib dipilih.';
    return;
  }
  if (!form.mulai || !form.selesai) {
    localError.value = 'Tanggal mulai dan selesai wajib diisi.';
    return;
  }
  if (form.selesai.getTime() < form.mulai.getTime()) {
    localError.value = 'Tanggal selesai harus sama atau setelah tanggal mulai.';
    return;
  }
  emit('save', {
    paket_id: form.paket_id,
    paket_tahap_id: null,
    judul: form.judul.trim(),
    uraian: form.uraian.trim(),
    mulai: form.mulai.toISOString(),
    selesai: form.selesai.toISOString(),
    all_day: form.all_day,
    warna: form.warna.trim() || null,
  });
}
</script>

<template>
  <AppModalDialog
    :visible="visible"
    variant="primary"
    icon="pi pi-calendar-plus"
    :title="dialogTitle"
    subtitle="Kegiatan manual pada agenda paket pengadaan"
    size="form"
    maximizable
    @update:visible="emit('update:visible', $event)"
  >
    <div class="pa-form">
      <Message v-if="errorMessage || localError" severity="error" :closable="false">
        {{ errorMessage || localError }}
      </Message>

      <label class="pa-field pa-span">
        <span>Paket <b class="pa-req">*</b></span>
        <Select
          v-model="form.paket_id"
          :options="paketItems"
          option-label="label"
          option-value="value"
          filter
          :filter-fields="['label']"
          placeholder="Pilih paket"
          size="small"
          :disabled="readonly"
          @filter="onPaketFilter"
        />
      </label>

      <label class="pa-field pa-span">
        <span>Judul <b class="pa-req">*</b></span>
        <InputText v-model="form.judul" size="small" maxlength="200" :disabled="readonly" />
      </label>

      <label class="pa-field pa-span">
        <span>Uraian</span>
        <Textarea v-model="form.uraian" rows="3" auto-resize size="small" maxlength="1000" :disabled="readonly" />
      </label>

      <label class="pa-field">
        <span>Mulai <b class="pa-req">*</b></span>
        <DatePicker
          v-model="form.mulai"
          :show-time="!form.all_day"
          hour-format="24"
          date-format="dd MM yy"
          show-icon
          size="small"
          :disabled="readonly"
        />
      </label>

      <label class="pa-field">
        <span>Selesai <b class="pa-req">*</b></span>
        <DatePicker
          v-model="form.selesai"
          :show-time="!form.all_day"
          hour-format="24"
          date-format="dd MM yy"
          show-icon
          size="small"
          :disabled="readonly"
        />
      </label>

      <label class="pa-field pa-inline">
        <ToggleSwitch v-model="form.all_day" :disabled="readonly" />
        <span>Sepanjang hari</span>
      </label>

      <label class="pa-field">
        <span>Warna</span>
        <div class="pa-color">
          <input
            type="color"
            class="pa-color-swatch"
            aria-label="Pilih warna kegiatan"
            :value="colorHex"
            :disabled="readonly"
            @input="form.warna = $event.target.value"
          />
          <InputText v-model="form.warna" size="small" placeholder="#2563eb" maxlength="9" :disabled="readonly" />
        </div>
      </label>
    </div>

    <template #footer>
      <Button
        v-if="mode !== 'create' && canDelete"
        label="Hapus"
        icon="pi pi-trash"
        severity="danger"
        outlined
        size="small"
        class="pa-footer-left"
        :disabled="saving"
        @click="emit('delete')"
      />
      <Button label="Tutup" severity="secondary" outlined size="small" :disabled="saving" @click="emit('update:visible', false)" />
      <Button
        v-if="readonly && canSave"
        label="Ubah"
        icon="pi pi-pencil"
        size="small"
        @click="emit('switch-edit')"
      />
      <Button v-if="!readonly" label="Simpan" icon="pi pi-check" size="small" :loading="saving" @click="onSave" />
    </template>
  </AppModalDialog>
</template>
