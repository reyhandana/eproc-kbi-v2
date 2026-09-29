<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';

// ============================================================
// CONSTANTS
// ============================================================
/** Tipe langkah: siapa yang mengerjakan. */
const STEP_OPTIONS = [
  { label: 'Level jabatan', value: 'Level' },
  { label: 'Semua di level', value: 'All Level' },
  { label: 'Unit organisasi', value: 'Organisasi' },
  { label: 'Jabatan tertentu', value: 'Jabatan' },
  { label: 'Pilihan pengguna', value: 'Pilihan' },
];

/** Aksi setelah langkah dikerjakan. */
const AKSI_OPTIONS = [
  { label: 'Lanjutkan ke langkah berikutnya', value: 'next' },
  { label: 'Selesai (akhiri alur)', value: 'finish' },
  { label: 'Ulangi sampai selesai', value: 'loop' },
];

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Baris langkah yang diubah; null = tambah baru. */
  level: { type: Object, default: null },
  /** Pilihan level [{ organisasi_level_id, organisasi_level_nama }]. */
  levelOptions: { type: Array, default: () => [] },
  /** Pilihan unit [{ organisasi_id, organisasi_kode, organisasi_nama }]. */
  organisasiOptions: { type: Array, default: () => [] },
  /** Pilihan jabatan [{ jabatan_id, jabatan_kode, jabatan_nama }]. */
  jabatanOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'save']);

// ============================================================
// LOCAL STATE
// ============================================================
/** Tipe langkah terpilih. */
const alurStep = ref('Level');
/** Deskripsi tugas. */
const deskripsi = ref('');
/** Referensi penerima sesuai tipe. */
const organisasiLevelId = ref(null);
const organisasiId = ref(null);
const jabatanId = ref(null);
const pilihanFlag = ref('');
/** Flag perilaku langkah. */
const approval = ref(false);
const editAll = ref(false);
const tembusan = ref(false);
const sign = ref(false);
/** Aksi setelah langkah dikerjakan. */
const alurAksi = ref('next');
/** Catatan singkat. */
const keterangan = ref('');
/** Langkah aktif. */
const aktif = ref(true);
/** Pesan validasi form. */
const formError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Judul dialog. */
const dialogTitle = computed(() => (props.level ? 'Ubah langkah' : 'Tambah langkah'));

/** Opsi jabatan dengan label gabungan kode + nama. */
const jabatanSelect = computed(() =>
  props.jabatanOptions.map((j) => ({ ...j, label: `${j.jabatan_kode} — ${j.jabatan_nama}` })),
);

/** Opsi unit dengan label gabungan kode + nama. */
const organisasiSelect = computed(() =>
  props.organisasiOptions.map((o) => ({ ...o, label: `${o.organisasi_kode} — ${o.organisasi_nama}` })),
);

// ============================================================
// HANDLERS
// ============================================================
/** Isi form dari langkah yang diedit atau nilai awal. */
function resetForm() {
  const l = props.level;
  formError.value = '';
  alurStep.value = l?.alur_step ?? 'Level';
  deskripsi.value = l?.alur_level_deskripsi ?? '';
  organisasiLevelId.value = l?.organisasi_level_id ?? null;
  organisasiId.value = l?.organisasi_id ?? null;
  jabatanId.value = l?.jabatan_id ?? null;
  pilihanFlag.value = l?.pilihan_flag ?? '';
  approval.value = Number(l?.approval ?? 0) === 1;
  editAll.value = Number(l?.edit_all ?? 0) === 1;
  tembusan.value = Number(l?.tembusan ?? 0) === 1;
  sign.value = Number(l?.sign ?? 0) === 1;
  alurAksi.value = l?.alur_aksi ?? 'next';
  keterangan.value = l?.alur_keterangan ?? '';
  aktif.value = l ? Number(l.alur_level_active) === 1 : true;
}

/** Validasi ringan lalu kirim payload; server tetap memvalidasi ulang. */
function submit() {
  formError.value = '';
  if (deskripsi.value.trim().length < 3) {
    formError.value = 'Deskripsi tugas minimal 3 karakter.';
    return;
  }
  const missing =
    ((alurStep.value === 'Level' || alurStep.value === 'All Level') && !organisasiLevelId.value) ||
    (alurStep.value === 'Organisasi' && !organisasiId.value) ||
    (alurStep.value === 'Jabatan' && !jabatanId.value) ||
    (alurStep.value === 'Pilihan' && !pilihanFlag.value.trim());
  if (missing) {
    formError.value = 'Lengkapi penerima untuk tipe langkah yang dipilih.';
    return;
  }
  emit('save', {
    alur_level_id: props.level?.alur_level_id ?? null,
    alur_step: alurStep.value,
    alur_level_deskripsi: deskripsi.value.trim(),
    organisasi_level_id: organisasiLevelId.value,
    organisasi_id: organisasiId.value,
    jabatan_id: jabatanId.value,
    pilihan_flag: pilihanFlag.value.trim(),
    approval: approval.value ? 1 : 0,
    edit_all: editAll.value ? 1 : 0,
    tembusan: tembusan.value ? 1 : 0,
    sign: sign.value ? 1 : 0,
    alur_aksi: alurAksi.value,
    alur_keterangan: keterangan.value.trim(),
    alur_level_active: aktif.value ? 1 : 0,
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
    :visible="visible"
    variant="primary"
    icon="pi pi-list"
    :title="dialogTitle"
    subtitle="Tentukan siapa yang mengerjakan langkah ini dan apa yang terjadi sesudahnya"
    size="md"
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message v-if="formError" severity="error" class="mb-3" :closable="false">{{ formError }}</Message>

    <Message
      v-if="alurStep === 'Pilihan' || alurAksi === 'loop'"
      severity="warn"
      class="mb-3"
      :closable="false"
    >
      Langkah "Pilihan pengguna" dan aksi "Ulangi sampai selesai" belum dapat dipakai pada persetujuan
      dokumen. Alur yang memuatnya akan ditolak saat dokumen diajukan.
    </Message>

    <div class="mas-form-grid">
      <div class="mas-field mas-full">
        <label for="mas-lv-step">Penerima langkah</label>
        <Select
          id="mas-lv-step"
          v-model="alurStep"
          :options="STEP_OPTIONS"
          option-label="label"
          option-value="value"
          class="w-full"
        />
      </div>

      <div v-if="alurStep === 'Level' || alurStep === 'All Level'" class="mas-field mas-full">
        <label for="mas-lv-level">Level</label>
        <Select
          id="mas-lv-level"
          v-model="organisasiLevelId"
          :options="levelOptions"
          option-label="organisasi_level_nama"
          option-value="organisasi_level_id"
          filter
          class="w-full"
        />
      </div>
      <div v-else-if="alurStep === 'Organisasi'" class="mas-field mas-full">
        <label for="mas-lv-org">Unit organisasi</label>
        <Select
          id="mas-lv-org"
          v-model="organisasiId"
          :options="organisasiSelect"
          option-label="label"
          option-value="organisasi_id"
          filter
          class="w-full"
        />
      </div>
      <div v-else-if="alurStep === 'Jabatan'" class="mas-field mas-full">
        <label for="mas-lv-jab">Jabatan</label>
        <Select
          id="mas-lv-jab"
          v-model="jabatanId"
          :options="jabatanSelect"
          option-label="label"
          option-value="jabatan_id"
          filter
          class="w-full"
        />
      </div>
      <div v-else class="mas-field mas-full">
        <label for="mas-lv-pilihan">Kode pilihan pengguna</label>
        <InputText id="mas-lv-pilihan" v-model="pilihanFlag" class="w-full" maxlength="64" />
        <p class="mas-hint">Penerima dipilih pengguna saat dokumen diproses, sesuai kode pilihan ini.</p>
      </div>

      <div class="mas-field mas-full">
        <label for="mas-lv-desk">Deskripsi tugas</label>
        <InputText id="mas-lv-desk" v-model="deskripsi" class="w-full" maxlength="255" />
      </div>

      <div class="mas-field mas-full">
        <label for="mas-lv-aksi">Setelah dikerjakan</label>
        <Select
          id="mas-lv-aksi"
          v-model="alurAksi"
          :options="AKSI_OPTIONS"
          option-label="label"
          option-value="value"
          class="w-full"
        />
      </div>

      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="approval" input-id="mas-lv-approval" />
        <label for="mas-lv-approval" class="mb-0">Persetujuan</label>
      </div>
      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="editAll" input-id="mas-lv-edit" />
        <label for="mas-lv-edit" class="mb-0">Boleh mengubah isi</label>
      </div>
      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="tembusan" input-id="mas-lv-tembusan" />
        <label for="mas-lv-tembusan" class="mb-0">Hanya tembusan</label>
      </div>
      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="sign" input-id="mas-lv-sign" />
        <label for="mas-lv-sign" class="mb-0">Penandatangan</label>
      </div>

      <div class="mas-field mas-full">
        <label for="mas-lv-ket">Catatan</label>
        <Textarea id="mas-lv-ket" v-model="keterangan" rows="2" auto-resize maxlength="100" class="w-full" />
      </div>
      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="aktif" input-id="mas-lv-aktif" />
        <label for="mas-lv-aktif" class="mb-0">Langkah aktif</label>
      </div>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined @click="emit('update:visible', false)" />
      <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="submit" />
    </template>
  </AppModalDialog>
</template>
