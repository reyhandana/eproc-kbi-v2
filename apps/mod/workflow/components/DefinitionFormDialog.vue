<script setup>
// ============================================================
// IMPORTS
// ============================================================
import { computed, ref, watch } from 'vue';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';

const props = defineProps({
  /** Dialog terbuka. */
  visible: { type: Boolean, default: false },
  /** Hanya ubah katalog (kunci proses tetap). */
  mode: { type: String, default: 'edit' },
  /** Baris definisi. */
  record: { type: Object, default: null },
  /** Pilihan module_key. */
  moduleOptions: { type: Array, default: () => [] },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server. */
  error: { type: String, default: '' },
});

const emit = defineEmits(['update:visible', 'save']);

/** Kunci proses (read-only). */
const workflowKey = ref('');
/** Nama tampilan. */
const name = ref('');
/** Modul bisnis. */
const moduleKey = ref('PROCUREMENT');
/** Aktif. */
const isEnabled = ref(true);
/** Galat lokal. */
const localError = ref('');

/** Judul dialog. */
const title = computed(() => 'Ubah workflow');
/** Pil header. */
const badge = computed(() => 'Ubah Data');
/** Label simpan. */
const saveLabel = computed(() => 'Simpan perubahan');
/** Label modul terpilih. */
const moduleLabel = computed(() => {
  const hit = props.moduleOptions.find((o) => String(o.value) === String(moduleKey.value));
  return hit?.label || moduleKey.value || '';
});
/** Jumlah isian wajib terisi. */
const filledRequired = computed(() => {
  let n = 0;
  if (String(workflowKey.value).trim()) n += 1;
  if (String(name.value).trim()) n += 1;
  if (String(moduleKey.value).trim()) n += 1;
  return n;
});
/** Persen kelengkapan 3 isian wajib. */
const percent = computed(() => Math.round((filledRequired.value / 3) * 100));
/** Form siap simpan. */
const formValid = computed(() => filledRequired.value === 3);
/** Galat tampil di dialog. */
const dialogError = computed(() => props.error || localError.value);
/** Baris ringkasan kanan. */
const summaryRows = computed(() => [
  { icon: 'pi pi-key', label: 'Kunci proses', value: workflowKey.value },
  { icon: 'pi pi-bookmark', label: 'Nama', value: name.value },
  { icon: 'pi pi-box', label: 'Modul', value: moduleLabel.value },
  { icon: 'pi pi-check-circle', label: 'Status', value: isEnabled.value ? 'Aktif' : 'Nonaktif' },
]);
/** Petunjuk ringkasan. */
const infoText = computed(
  () =>
    'Kunci proses terikat di modul bisnis dan tidak dapat diubah. Sesuaikan nama, modul, atau status aktif.',
);

/** Isi form dari record. */
function fill() {
  localError.value = '';
  const rec = props.record || {};
  workflowKey.value = String(rec.workflow_key ?? '');
  name.value = String(rec.name ?? '');
  moduleKey.value = String(rec.module_key ?? 'PROCUREMENT');
  isEnabled.value = Number(rec.is_enabled ?? 1) === 1;
}

watch(
  () => [props.visible, props.record],
  () => {
    if (props.visible) fill();
  },
);

/** Kirim payload ubah. */
function handleSave() {
  localError.value = '';
  if (!String(name.value).trim()) {
    localError.value = 'Nama workflow wajib diisi.';
    return;
  }
  emit('save', {
    id: props.record?.id ?? null,
    workflow_key: workflowKey.value,
    name: name.value,
    module_key: moduleKey.value,
    is_enabled: isEnabled.value ? 1 : 0,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-sitemap"
    :title="title"
    :badge="badge"
    subtitle="Katalog proses yang dipakai modul bisnis"
    :save-label="saveLabel"
    :saving="saving"
    :error="dialogError"
    :valid="formValid"
    :percent="percent"
    :summary-rows="summaryRows"
    :info="infoText"
    width="min(56rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="handleSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm" aria-hidden="true"><i class="pi pi-book"></i></span>
        <div>
          <h3 class="afd-section-title">Informasi katalog</h3>
          <p class="afd-section-hint">Identitas proses untuk dicari dan dipanggil engine.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field">
          <label for="wf-def-key">Kunci proses</label>
          <InputText
            id="wf-def-key"
            v-model="workflowKey"
            size="small"
            class="w-full"
            disabled
          />
          <small class="afd-hint">Tetap; dipanggil hard-coded dari modul bisnis.</small>
        </div>
        <div class="afd-field">
          <label for="wf-def-name">Nama <span class="afd-req">*</span></label>
          <InputText
            id="wf-def-name"
            v-model="name"
            size="small"
            class="w-full"
            placeholder="Persetujuan Purchase Request"
          />
        </div>
        <div class="afd-field">
          <label for="wf-def-module">Modul bisnis <span class="afd-req">*</span></label>
          <Select
            id="wf-def-module"
            v-model="moduleKey"
            :options="moduleOptions"
            option-label="label"
            option-value="value"
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field">
          <label for="wf-def-enabled">Aktif</label>
          <ToggleSwitch id="wf-def-enabled" v-model="isEnabled" />
          <small class="afd-hint">Nonaktif: engine tidak memakai proses ini untuk transaksi baru.</small>
        </div>
      </div>
    </section>
  </AppFormDialog>
</template>
