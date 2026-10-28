<script setup>
/**
 * Dialog catat daftar hitam: jenis, alasan, periode, dan bukti.
 */
import { computed, ref, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import Select from 'primevue/select';
import SelectButton from 'primevue/selectbutton';
import Textarea from 'primevue/textarea';
import { useApi } from '@/composables/useApi';
import { useUtils } from '@/composables/useUtils';
import { unwrapList } from '../../_shared/eprocMdHelpers.ts';
import { evaluateForm, summaryRows, validateForSave } from '../form-rules.ts';

const props = defineProps({
  /** Dialog terlihat. */
  visible: { type: Boolean, default: false },
  /** ID modul dispatcher. */
  moduleId: { type: String, required: true },
  /** Prefill penyedia saat dibuka dari detail vendor. */
  presetVendorId: { type: String, default: '' },
  /** Nama penyedia prefill. */
  presetVendorNama: { type: String, default: '' },
  /** Sedang menyimpan. */
  saving: { type: Boolean, default: false },
  /** Galat server di dalam dialog. */
  error: { type: String, default: '' },
  /** Gabungkan user_jabatan_id ke payload API. */
  withWorkContext: { type: Function, default: (p) => p ?? {} },
});
const emit = defineEmits(['update:visible', 'save']);

const { module, moduleWithFiles } = useApi();
const { formatUserFacingError, formatDate } = useUtils();

/** Penyedia terpilih. */
const vendorId = ref('');
/** Jenis sementara | permanen. */
const jenis = ref('sementara');
/** Alasan sanksi. */
const alasan = ref('');
/** Tanggal mulai. */
const mulai = ref(null);
/** Tanggal akhir (hanya sementara). */
const selesai = ref(null);
/** URL bukti yang sudah diunggah. */
const buktiPath = ref('');
/** Nama berkas bukti. */
const buktiNama = ref('');
/** MIME bukti. */
const buktiMime = ref('');
/** Ukuran bukti (byte). */
const buktiUkuran = ref(0);
/** Sedang mengunggah. */
const uploading = ref(false);
/** Galat lokal. */
const localError = ref('');
/** Opsi penyedia. */
const vendorOptions = ref([]);

/** Pilihan jenis. */
const jenisOptions = [
  { label: 'Sementara', value: 'sementara' },
  { label: 'Permanen', value: 'permanen' },
];

/** Tanggal ke YYYY-MM-DD. */
function toIso(value) {
  if (!value) return '';
  if (typeof value === 'string') return value.slice(0, 10);
  const y = value.getFullYear();
  const m = String(value.getMonth() + 1).padStart(2, '0');
  const d = String(value.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Nama penyedia terpilih untuk ringkasan. */
const vendorNama = computed(() => {
  const found = vendorOptions.value.find((v) => v.vendor_id === vendorId.value);
  return found?.vendor_nama || props.presetVendorNama || '';
});

/** Isian yang dinilai kelengkapannya. */
const formValues = computed(() => ({
  vendor_id: vendorId.value,
  vendor_nama: vendorNama.value,
  jenis: jenis.value,
  alasan: alasan.value,
  mulai: toIso(mulai.value),
  selesai: jenis.value === 'permanen' ? '' : toIso(selesai.value),
  bukti_path: buktiPath.value,
  bukti_nama: buktiNama.value,
}));

/** Kelengkapan panel kanan. */
const evaluation = computed(() => evaluateForm(formValues.value));
/** Ringkasan live; tanggal ditampilkan ramah. */
const summary = computed(() => {
  const rows = summaryRows(formValues.value);
  const mulaiLabel = mulai.value ? formatDate(toIso(mulai.value), 'DM3Y') : '—';
  const selesaiLabel = jenis.value === 'permanen'
    ? 'tanpa batas'
    : (selesai.value ? formatDate(toIso(selesai.value), 'DM3Y') : '—');
  return rows.map((row) => (
    row.label === 'Periode' ? { ...row, value: `${mulaiLabel} – ${selesaiLabel}` } : row
  ));
});

/** Muat pilihan penyedia. */
async function loadVendors() {
  try {
    const res = await module(props.moduleId, 'vendor', 'picklist', props.withWorkContext({
      vendor_id: props.presetVendorId || undefined,
    }));
    vendorOptions.value = unwrapList(res.result);
  } catch (e) {
    localError.value = formatUserFacingError(e);
  }
}

/** Reset setiap dialog dibuka. */
watch(() => props.visible, (open) => {
  if (!open) return;
  vendorId.value = props.presetVendorId || '';
  jenis.value = 'sementara';
  alasan.value = '';
  mulai.value = new Date();
  selesai.value = null;
  buktiPath.value = '';
  buktiNama.value = '';
  buktiMime.value = '';
  buktiUkuran.value = 0;
  localError.value = '';
  void loadVendors();
});

/** Unggah bukti setelah penyedia dipilih. */
async function pilihBerkas(file) {
  if (!vendorId.value) {
    localError.value = 'Pilih penyedia terlebih dahulu, lalu unggah bukti.';
    return;
  }
  uploading.value = true;
  localError.value = '';
  try {
    const res = await moduleWithFiles(
      props.moduleId,
      'blacklist',
      'file_upload',
      props.withWorkContext({ vendor_id: vendorId.value }),
      { file },
    );
    const data = res.result?.result ?? res.result ?? {};
    buktiPath.value = data.url || '';
    buktiNama.value = data.nama || file.name;
    buktiMime.value = data.mime || '';
    buktiUkuran.value = Number(data.ukuran ?? file.size ?? 0);
  } catch (e) {
    localError.value = formatUserFacingError(e);
  } finally {
    uploading.value = false;
  }
}

/** Lepas bukti terpilih. */
function lepasBerkas() {
  buktiPath.value = '';
  buktiNama.value = '';
  buktiMime.value = '';
  buktiUkuran.value = 0;
}

/** Ganti penyedia membatalkan bukti lama (path terikat penyedia). */
watch(vendorId, (next, prev) => {
  if (prev && next !== prev) lepasBerkas();
});

/** Validasi lalu kirim ke induk. */
function onSave() {
  const message = validateForSave(formValues.value);
  if (message) {
    localError.value = message;
    return;
  }
  localError.value = '';
  emit('save', {
    vendor_id: vendorId.value,
    jenis: jenis.value,
    alasan: alasan.value.trim(),
    mulai: toIso(mulai.value),
    selesai: jenis.value === 'permanen' ? '' : toIso(selesai.value),
    bukti_path: buktiPath.value,
    bukti_nama: buktiNama.value,
    bukti_mime: buktiMime.value,
    bukti_ukuran: buktiUkuran.value,
  });
}
</script>

<template>
  <AppFormDialog
    :visible="visible"
    icon="pi pi-ban"
    title="Catat daftar hitam"
    badge="Data Baru"
    subtitle="Sementara punya tanggal akhir. Permanen berlaku sampai dicabut."
    save-label="Simpan daftar hitam"
    :saving="saving"
    :save-disabled="uploading"
    :error="localError || error"
    :percent="evaluation.percent"
    :valid="evaluation.valid"
    :summary-rows="summary"
    info="Bukti wajib diunggah. Penyedia yang masih terkena sanksi tidak dapat dicatat ulang."
    width="min(66rem, 96vw)"
    @update:visible="(v) => emit('update:visible', v)"
    @save="onSave"
  >
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm"><i class="pi pi-ban" aria-hidden="true" /></span>
        <div>
          <h3 class="afd-section-title">Informasi sanksi</h3>
          <p class="afd-section-hint">Lengkapi penyedia, jenis, alasan, dan masa berlaku.</p>
        </div>
      </div>
      <div class="afd-grid">
        <div class="afd-field afd-span-2">
          <label for="vbl-vendor">Penyedia <span class="afd-req">*</span></label>
          <Select
            id="vbl-vendor"
            v-model="vendorId"
            :options="vendorOptions"
            option-label="vendor_nama"
            option-value="vendor_id"
            placeholder="Pilih penyedia"
            filter
            size="small"
            class="w-full"
          />
        </div>
        <div class="afd-field afd-span-2">
          <label>Jenis <span class="afd-req">*</span></label>
          <SelectButton v-model="jenis" :options="jenisOptions" option-label="label" option-value="value" :allow-empty="false" />
        </div>
        <div class="afd-field">
          <label for="vbl-mulai">Mulai <span class="afd-req">*</span></label>
          <DatePicker id="vbl-mulai" v-model="mulai" date-format="dd MM yy" show-icon size="small" class="w-full" />
        </div>
        <div v-if="jenis === 'sementara'" class="afd-field">
          <label for="vbl-selesai">Berakhir <span class="afd-req">*</span></label>
          <DatePicker id="vbl-selesai" v-model="selesai" date-format="dd MM yy" show-icon size="small" class="w-full" />
          <small class="afd-hint">Wajib untuk daftar hitam sementara.</small>
        </div>
        <div class="afd-field afd-span-2">
          <label for="vbl-alasan">Alasan <span class="afd-req">*</span></label>
          <Textarea id="vbl-alasan" v-model="alasan" rows="4" maxlength="4000" size="small" class="w-full" />
          <small class="afd-hint">{{ alasan.length }}/4000</small>
        </div>
      </div>
    </section>
    <section class="afd-section">
      <div class="afd-section-head">
        <span class="afd__tile afd__tile--sm"><i class="pi pi-paperclip" aria-hidden="true" /></span>
        <div>
          <h3 class="afd-section-title">Bukti</h3>
          <p class="afd-section-hint">PDF, gambar, Word, atau Excel. Maksimal 10 MB.</p>
        </div>
      </div>
      <AppFileDropzone
        :url="buktiPath"
        :file-name="buktiNama"
        :size="buktiUkuran"
        :uploading="uploading"
        accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx"
        hint="Unggah setelah memilih penyedia · PDF, gambar, Word, atau Excel · Maks. 10 MB"
        @select="pilihBerkas"
        @clear="lepasBerkas"
        @invalid="(m) => (localError = m)"
      />
    </section>
  </AppFormDialog>
</template>
