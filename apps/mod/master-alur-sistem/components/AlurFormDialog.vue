<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import AutoComplete from 'primevue/autocomplete';
import Button from 'primevue/button';
import Checkbox from 'primevue/checkbox';
import InputNumber from 'primevue/inputnumber';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';

// ============================================================
// PROPS & EMITS
// ============================================================
const props = defineProps({
  /** Visibilitas dialog. */
  visible: { type: Boolean, default: false },
  /** Baris alur yang diubah; null = tambah baru. */
  alur: { type: Object, default: null },
  /** Pilihan instansi [{ instansi_id, instansi_nama }]. */
  instansiOptions: { type: Array, default: () => [] },
  /** Saran flag [{ flag }]. */
  flagOptions: { type: Array, default: () => [] },
  /** Semua jenis dokumen [{ jenis_dokumen_id, jenis_dokumen_nama }]. */
  jenisDokumenOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible', 'save']);

// ============================================================
// LOCAL STATE
// ============================================================
/** Nilai instansi; 'semua' = berlaku untuk semua instansi. */
const instansiId = ref('semua');
/** Nama alur. */
const alurNama = ref('');
/** Keterangan alur. */
const alurKeterangan = ref('');
/** Flag alur (array string). */
const alurFlag = ref([]);
/** Batas nilai dokumen (opsional): alur dipakai bila nilai ≥ minimum dan < maksimum. */
const nilaiMin = ref(null);
const nilaiMax = ref(null);
/** Alur aktif. */
const alurActive = ref(true);
/** Isi otomatis. */
const alurAutofill = ref(false);
/** Pilihan jenis dokumen: id → { pakai, as_default }. */
const picks = ref({});
/** Pesan validasi form. */
const formError = ref('');

// ============================================================
// COMPUTED
// ============================================================
/** Judul dialog. */
const dialogTitle = computed(() => (props.alur ? 'Ubah alur' : 'Tambah alur'));

/** Opsi Select instansi dengan pilihan "Semua instansi". */
const instansiSelectOptions = computed(() => [
  { instansi_id: 'semua', instansi_nama: 'Semua instansi' },
  ...props.instansiOptions,
]);

/** Saran flag yang belum dipilih. */
const flagSuggestions = computed(() =>
  props.flagOptions.map((f) => f.flag).filter((f) => !alurFlag.value.includes(f)),
);

// ============================================================
// HANDLERS
// ============================================================
/** Isi form dari alur yang diedit atau nilai awal. */
function resetForm() {
  const a = props.alur;
  formError.value = '';
  instansiId.value = a?.instansi_id ?? 'semua';
  alurNama.value = a?.alur_nama ?? '';
  alurKeterangan.value = a?.alur_keterangan ?? '';
  alurFlag.value = Array.isArray(a?.alur_flag) ? [...a.alur_flag] : [];
  nilaiMin.value = a?.alur_nilai_min != null ? Number(a.alur_nilai_min) : null;
  nilaiMax.value = a?.alur_nilai_max != null ? Number(a.alur_nilai_max) : null;
  alurActive.value = a ? Number(a.alur_active) === 1 : true;
  alurAutofill.value = a ? Number(a.alur_autofill) === 1 : false;
  const map = {};
  for (const jd of a?.jenis_dokumen ?? []) {
    map[jd.jenis_dokumen_id] = { pakai: true, as_default: Boolean(jd.as_default) };
  }
  picks.value = map;
}

/** Tambah flag dari saran ke daftar. */
function addFlag(flag) {
  if (!alurFlag.value.includes(flag)) alurFlag.value = [...alurFlag.value, flag];
}

/** Centang/lepas pemakaian jenis dokumen; lepas juga mencabut status bawaan. */
function togglePakai(id, value) {
  picks.value = { ...picks.value, [id]: { pakai: value, as_default: value ? Boolean(picks.value[id]?.as_default) : false } };
}

/** Centang bawaan otomatis menandai jenis dokumen sebagai pemakai. */
function toggleDefault(id, value) {
  picks.value = { ...picks.value, [id]: { pakai: value ? true : Boolean(picks.value[id]?.pakai), as_default: value } };
}

/** Validasi ringan lalu kirim payload ke induk. */
function submit() {
  formError.value = '';
  if (!alurNama.value.trim()) {
    formError.value = 'Nama alur wajib diisi.';
    return;
  }
  if (nilaiMin.value != null && nilaiMax.value != null && nilaiMin.value >= nilaiMax.value) {
    formError.value = 'Nilai minimum harus lebih kecil dari nilai maksimum.';
    return;
  }
  const jenisDokumen = Object.entries(picks.value)
    .filter(([, v]) => v.pakai)
    .map(([id, v]) => ({ jenis_dokumen_id: id, as_default: v.as_default }));
  if (jenisDokumen.length > 0 && alurFlag.value.length === 0) {
    formError.value = 'Isi minimal satu flag alur sebelum memilih jenis dokumen.';
    return;
  }
  emit('save', {
    alur_id: props.alur?.alur_id ?? null,
    instansi_id: instansiId.value === 'semua' ? null : instansiId.value,
    alur_nama: alurNama.value.trim(),
    alur_keterangan: alurKeterangan.value.trim(),
    alur_flag: alurFlag.value,
    alur_nilai_min: nilaiMin.value,
    alur_nilai_max: nilaiMax.value,
    alur_active: alurActive.value ? 1 : 0,
    alur_autofill: alurAutofill.value ? 1 : 0,
    jenis_dokumen: jenisDokumen,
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
    icon="pi pi-sitemap"
    :title="dialogTitle"
    subtitle="Atur nama, cakupan, dan jenis dokumen yang memakai alur ini"
    size="form"
    maximizable
    @update:visible="(v) => emit('update:visible', v)"
  >
    <Message v-if="formError" severity="error" class="mb-3" :closable="false">{{ formError }}</Message>

    <div class="mas-form-grid">
      <div class="mas-field">
        <label for="mas-alur-instansi">Instansi</label>
        <Select
          id="mas-alur-instansi"
          v-model="instansiId"
          :options="instansiSelectOptions"
          option-label="instansi_nama"
          option-value="instansi_id"
          filter
          class="w-full"
        />
        <p class="mas-hint">Pilih "Semua instansi" bila alur berlaku untuk seluruh instansi.</p>
      </div>
      <div class="mas-field">
        <label for="mas-alur-nama">Nama alur</label>
        <InputText id="mas-alur-nama" v-model="alurNama" class="w-full" maxlength="255" />
      </div>
      <div class="mas-field mas-full">
        <label for="mas-alur-ket">Keterangan</label>
        <Textarea id="mas-alur-ket" v-model="alurKeterangan" rows="2" auto-resize class="w-full" />
      </div>
      <div class="mas-field mas-full">
        <label for="mas-alur-flag">Flag alur</label>
        <AutoComplete
          v-model="alurFlag"
          input-id="mas-alur-flag"
          multiple
          :typeahead="false"
          fluid
          placeholder="Ketik flag lalu tekan Enter"
        />
        <div v-if="flagSuggestions.length" class="mt-2">
          <button
            v-for="f in flagSuggestions"
            :key="f"
            type="button"
            class="mas-chip"
            style="border: 0; cursor: pointer"
            @click="addFlag(f)"
          >
            + {{ f }}
          </button>
        </div>
        <p class="mas-hint">Flag menentukan dokumen atau proses mana yang boleh memakai alur ini.</p>
      </div>
      <div class="mas-field">
        <label for="mas-alur-nmin">Nilai minimum (opsional)</label>
        <InputNumber id="mas-alur-nmin" v-model="nilaiMin" mode="currency" currency="IDR" locale="id-ID" :min="0" fluid />
      </div>
      <div class="mas-field">
        <label for="mas-alur-nmax">Nilai maksimum (opsional)</label>
        <InputNumber id="mas-alur-nmax" v-model="nilaiMax" mode="currency" currency="IDR" locale="id-ID" :min="0" fluid />
      </div>
      <p class="mas-hint mas-full" style="margin-top: -0.5rem">
        Isi bila jumlah langkah persetujuan bergantung pada nilai dokumen, misalnya HPS. Dokumen dengan nilai
        sama dengan atau di atas minimum dan di bawah maksimum memakai alur ini. Kosongkan untuk semua nilai.
        Flag alur harus sama dengan jenis dokumen persetujuan (mis. request, prinsip, anggaran, bast).
      </p>
      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="alurActive" input-id="mas-alur-active" />
        <label for="mas-alur-active" class="mb-0">Aktif</label>
      </div>
      <div class="mas-field flex align-items-center gap-2">
        <ToggleSwitch v-model="alurAutofill" input-id="mas-alur-autofill" />
        <label for="mas-alur-autofill" class="mb-0">Isi penerima otomatis</label>
      </div>

      <div class="mas-full">
        <h3 class="text-sm font-semibold mt-2 mb-2">Jenis dokumen pemakai alur</h3>
        <table class="mas-jd-table">
          <thead>
            <tr>
              <th>Jenis dokumen</th>
              <th class="mas-center">Pakai alur</th>
              <th class="mas-center">Alur bawaan</th>
            </tr>
          </thead>
          <tbody>
            <tr v-if="!jenisDokumenOptions.length">
              <td colspan="3" class="mas-empty">Belum ada jenis dokumen.</td>
            </tr>
            <tr v-for="jd in jenisDokumenOptions" :key="jd.jenis_dokumen_id">
              <td>{{ jd.jenis_dokumen_nama }}</td>
              <td class="mas-center">
                <Checkbox
                  :model-value="Boolean(picks[jd.jenis_dokumen_id]?.pakai)"
                  binary
                  :aria-label="`Pakai alur untuk ${jd.jenis_dokumen_nama}`"
                  @update:model-value="(v) => togglePakai(jd.jenis_dokumen_id, v)"
                />
              </td>
              <td class="mas-center">
                <Checkbox
                  :model-value="Boolean(picks[jd.jenis_dokumen_id]?.as_default)"
                  binary
                  :aria-label="`Jadikan alur bawaan untuk ${jd.jenis_dokumen_nama}`"
                  @update:model-value="(v) => toggleDefault(jd.jenis_dokumen_id, v)"
                />
              </td>
            </tr>
          </tbody>
        </table>
        <p class="mas-hint">
          Alur bawaan dipakai otomatis saat dokumen dibuat. Setiap jenis dokumen hanya punya satu alur bawaan
          per instansi dan flag; memilih di sini menggantikan alur bawaan sebelumnya.
        </p>
      </div>
    </div>

    <template #footer>
      <Button label="Batal" severity="secondary" outlined @click="emit('update:visible', false)" />
      <Button label="Simpan" icon="pi pi-check" :loading="saving" @click="submit" />
    </template>
  </AppModalDialog>
</template>
